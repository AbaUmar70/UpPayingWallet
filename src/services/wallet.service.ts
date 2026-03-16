import { prisma } from '../lib/prisma';
import { ledgerService } from './ledger.service';
import { TransferRequest, WalletTransactionRequest, TransactionResult } from '../types/ledger';
import { Prisma } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';

export class WalletService {
  async createWallet(userId: string, type: string = 'USER'): Promise<string> {
    const walletNumber = this.generateWalletNumber();
    
    const wallet = await prisma.wallet.create({
      data: {
        userId,
        walletNumber,
        type: type as any,
        status: 'ACTIVE',
        balance: {
          create: {
            available: 0,
            ledger: 0,
            pending: 0,
            frozen: 0,
          },
        },
      },
    });

    await prisma.ledgerAccount.create({
      data: {
        walletId: wallet.id,
        accountNumber: `LA${walletNumber}`,
        name: `Ledger Account ${walletNumber}`,
        type: 'ASSET',
        category: 'WALLET',
      },
    });

    return wallet.id;
  }

  private generateWalletNumber(): string {
    const prefix = 'UP';
    const random = Math.floor(Math.random() * 10000000000)
      .toString()
      .padStart(10, '0');
    return `${prefix}${random}`;
  }

  async getWalletById(walletId: string) {
    return prisma.wallet.findUnique({
      where: { id: walletId },
      include: {
        balance: true,
        user: {
          include: {
            profile: true,
          },
        },
      },
    });
  }

  async getWalletByNumber(walletNumber: string) {
    return prisma.wallet.findUnique({
      where: { walletNumber },
      include: {
        balance: true,
        user: {
          include: {
            profile: true,
          },
        },
      },
    });
  }

  async getBalance(walletId: string): Promise<{
    available: number;
    ledger: number;
    pending: number;
    frozen: number;
  }> {
    const balance = await prisma.walletBalance.findUnique({
      where: { walletId },
    });

    if (!balance) {
      throw new Error('Wallet balance not found');
    }

    return {
      available: Number(balance.available),
      ledger: Number(balance.ledger),
      pending: Number(balance.pending),
      frozen: Number(balance.frozen),
    };
  }

  async transfer(request: TransferRequest): Promise<TransactionResult> {
    const { fromWalletId, toWalletId, amount, description, fee, feeWalletId } = request;
    const reference = request.reference || `TXN${Date.now()}${uuidv4().slice(0, 8).toUpperCase()}`;

    try {
      const result = await prisma.$transaction(async (tx) => {
        const fromWallet = await tx.wallet.findUnique({
          where: { id: fromWalletId },
          include: { balance: true },
        });

        if (!fromWallet || !fromWallet.balance) {
          throw new Error('Source wallet not found');
        }

        if (Number(fromWallet.balance.available) < amount) {
          throw new Error('Insufficient funds');
        }

        const toWallet = await tx.wallet.findUnique({
          where: { id: toWalletId },
        });

        if (!toWallet) {
          throw new Error('Destination wallet not found');
        }

        const fromLedgerAccount = await tx.ledgerAccount.findUnique({
          where: { walletId: fromWalletId },
        });

        const toLedgerAccount = await tx.ledgerAccount.findUnique({
          where: { walletId: toWalletId },
        });

        if (!fromLedgerAccount || !toLedgerAccount) {
          throw new Error('Ledger accounts not found');
        }

        await ledgerService.createTransaction({
          reference,
          description: description || 'Wallet Transfer',
          entries: [
            {
              ledgerAccountId: fromLedgerAccount.id,
              entryType: 'DEBIT',
              amount,
              description: `Transfer from ${fromWallet.walletNumber}`,
            },
            {
              ledgerAccountId: toLedgerAccount.id,
              entryType: 'CREDIT',
              amount,
              description: `Transfer to ${toWallet.walletNumber}`,
            },
          ],
        }, tx);

        if (fee && fee > 0 && feeWalletId) {
          const feeLedgerAccount = await tx.ledgerAccount.findUnique({
            where: { walletId: feeWalletId },
          });

          if (feeLedgerAccount) {
            await ledgerService.createTransaction({
              reference: `${reference}_FEE`,
              description: 'Transfer fee',
              entries: [
                {
                  ledgerAccountId: fromLedgerAccount.id,
                  entryType: 'DEBIT',
                  amount: fee,
                  description: 'Transfer fee charged',
                },
                {
                  ledgerAccountId: feeLedgerAccount.id,
                  entryType: 'CREDIT',
                  amount: fee,
                  description: 'Transfer fee received',
                },
              ],
            }, tx);
          }
        }

        await tx.walletBalance.update({
          where: { walletId: fromWalletId },
          data: {
            available: {
              decrement: amount + (fee || 0),
            },
            ledger: {
              decrement: amount + (fee || 0),
            },
          },
        });

        await tx.walletBalance.update({
          where: { walletId: toWalletId },
          data: {
            available: {
              increment: amount,
            },
            ledger: {
              increment: amount,
            },
          },
        });

        await tx.transaction.create({
          data: {
            reference,
            walletId: fromWalletId,
            typeCode: 'TRANSFER',
            statusCode: 'COMPLETED',
            amount: amount,
            fee: fee || 0,
            totalAmount: amount + (fee || 0),
            description: description || 'Wallet Transfer',
            completedAt: new Date(),
            counterparties: {
              create: {
                type: 'CREDIT',
                walletId: toWalletId,
                walletNumber: toWallet.walletNumber,
              },
            },
          },
        });

        await tx.transaction.create({
          data: {
            reference: `${reference}_RECEIVE`,
            walletId: toWalletId,
            typeCode: 'TRANSFER',
            statusCode: 'COMPLETED',
            amount: amount,
            fee: 0,
            totalAmount: amount,
            description: `Received from ${fromWallet.walletNumber}`,
            completedAt: new Date(),
            counterparties: {
              create: {
                type: 'DEBIT',
                walletId: fromWalletId,
                walletNumber: fromWallet.walletNumber,
              },
            },
          },
        });

        return { reference };
      });

      return {
        success: true,
        reference: result.reference,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Transfer failed',
      };
    }
  }

  async deposit(walletId: string, amount: number, description?: string): Promise<TransactionResult> {
    const reference = `DEP${Date.now()}${uuidv4().slice(0, 8).toUpperCase()}`;

    try {
      const result = await prisma.$transaction(async (tx) => {
        const wallet = await tx.wallet.findUnique({
          where: { id: walletId },
        });

        if (!wallet) {
          throw new Error('Wallet not found');
        }

        const ledgerAccount = await tx.ledgerAccount.findUnique({
          where: { walletId },
        });

        if (!ledgerAccount) {
          throw new Error('Ledger account not found');
        }

        const platformWallet = await tx.ledgerAccount.findFirst({
          where: {
            accountNumber: 'LA_PLATFORM',
          },
        });

        if (!platformWallet) {
          throw new Error('Platform ledger account not found');
        }

        await ledgerService.createTransaction({
          reference,
          description: description || 'Deposit',
          entries: [
            {
              ledgerAccountId: platformWallet.id,
              entryType: 'DEBIT',
              amount,
              description: 'Deposit to wallet',
            },
            {
              ledgerAccountId: ledgerAccount.id,
              entryType: 'CREDIT',
              amount,
              description: `Deposit to ${wallet.walletNumber}`,
            },
          ],
        }, tx);

        await tx.walletBalance.update({
          where: { walletId },
          data: {
            available: { increment: amount },
            ledger: { increment: amount },
          },
        });

        await tx.transaction.create({
          data: {
            reference,
            walletId,
            typeCode: 'DEPOSIT',
            statusCode: 'COMPLETED',
            amount,
            fee: 0,
            totalAmount: amount,
            description: description || 'Deposit',
            completedAt: new Date(),
          },
        });

        return { reference };
      });

      return {
        success: true,
        reference: result.reference,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Deposit failed',
      };
    }
  }

  async withdraw(walletId: string, amount: number, description?: string): Promise<TransactionResult> {
    const reference = `WDR${Date.now()}${uuidv4().slice(0, 8).toUpperCase()}`;

    try {
      const result = await prisma.$transaction(async (tx) => {
        const wallet = await tx.wallet.findUnique({
          where: { id: walletId },
          include: { balance: true },
        });

        if (!wallet || !wallet.balance) {
          throw new Error('Wallet not found');
        }

        if (Number(wallet.balance.available) < amount) {
          throw new Error('Insufficient funds');
        }

        const ledgerAccount = await tx.ledgerAccount.findUnique({
          where: { walletId },
        });

        if (!ledgerAccount) {
          throw new Error('Ledger account not found');
        }

        const platformWallet = await tx.ledgerAccount.findFirst({
          where: {
            accountNumber: 'LA_PLATFORM',
          },
        });

        if (!platformWallet) {
          throw new Error('Platform ledger account not found');
        }

        await ledgerService.createTransaction({
          reference,
          description: description || 'Withdrawal',
          entries: [
            {
              ledgerAccountId: ledgerAccount.id,
              entryType: 'DEBIT',
              amount,
              description: `Withdrawal from ${wallet.walletNumber}`,
            },
            {
              ledgerAccountId: platformWallet.id,
              entryType: 'CREDIT',
              amount,
              description: 'Withdrawal from wallet',
            },
          ],
        }, tx);

        await tx.walletBalance.update({
          where: { walletId },
          data: {
            available: { decrement: amount },
            ledger: { decrement: amount },
          },
        });

        await tx.transaction.create({
          data: {
            reference,
            walletId,
            typeCode: 'WITHDRAWAL',
            statusCode: 'COMPLETED',
            amount,
            fee: 0,
            totalAmount: amount,
            description: description || 'Withdrawal',
            completedAt: new Date(),
          },
        });

        return { reference };
      });

      return {
        success: true,
        reference: result.reference,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Withdrawal failed',
      };
    }
  }
}

export const walletService = new WalletService();
