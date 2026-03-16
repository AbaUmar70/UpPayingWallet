import { prisma } from '../lib/prisma';
import { ledgerService } from './ledger.service';
import { Prisma } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';

export class AgentService {
  async createAgent(
    userId: string,
    businessName: string,
    location?: string
  ): Promise<string> {
    const agentCode = this.generateAgentCode();

    const agent = await prisma.agent.create({
      data: {
        userId,
        agentCode,
        businessName,
        location,
        status: 'PENDING',
        level: 'BRONZE',
      },
    });

    return agent.id;
  }

  private generateAgentCode(): string {
    const prefix = 'AGT';
    const random = Math.floor(Math.random() * 1000000)
      .toString()
      .padStart(6, '0');
    return `${prefix}${random}`;
  }

  async approveAgent(agentId: string): Promise<void> {
    await prisma.agent.update({
      where: { id: agentId },
      data: {
        status: 'ACTIVE',
        approvalDate: new Date(),
      },
    });
  }

  async getAgentById(agentId: string) {
    return prisma.agent.findUnique({
      where: { id: agentId },
      include: {
        user: {
          include: {
            profile: true,
            wallet: true,
          },
        },
        locations: true,
        posDevices: true,
      },
    });
  }

  async getAgentByCode(agentCode: string) {
    return prisma.agent.findUnique({
      where: { agentCode },
      include: {
        user: {
          include: {
            profile: true,
            wallet: true,
          },
        },
        locations: true,
        posDevices: true,
      },
    });
  }

  async processCashDeposit(
    agentId: string,
    customerWalletId: string,
    amount: number
  ): Promise<{ success: boolean; reference?: string; error?: string }> {
    const reference = `CASH_IN${Date.now()}${uuidv4().slice(0, 6).toUpperCase()}`;
    const platformFee = 100;
    const agentCommission = 60;

    try {
      const result = await prisma.$transaction(async (tx) => {
        const agent = await tx.agent.findUnique({
          where: { id: agentId },
          include: {
            user: {
              include: {
                wallet: true,
              },
            },
          },
        });

        if (!agent || !agent.user.wallet) {
          throw new Error('Agent wallet not found');
        }

        if (agent.status !== 'ACTIVE') {
          throw new Error('Agent is not active');
        }

        const customerWallet = await tx.wallet.findUnique({
          where: { id: customerWalletId },
          include: { balance: true },
        });

        if (!customerWallet || !customerWallet.balance) {
          throw new Error('Customer wallet not found');
        }

        const agentLedgerAccount = await tx.ledgerAccount.findUnique({
          where: { walletId: agent.user.wallet.id },
        });

        const customerLedgerAccount = await tx.ledgerAccount.findUnique({
          where: { walletId: customerWalletId },
        });

        const platformLedgerAccount = await tx.ledgerAccount.findFirst({
          where: { accountNumber: 'LA_PLATFORM' },
        });

        if (!agentLedgerAccount || !customerLedgerAccount || !platformLedgerAccount) {
          throw new Error('Ledger accounts not found');
        }

        await ledgerService.createTransaction({
          reference,
          description: 'Cash Deposit via Agent',
          entries: [
            {
              ledgerAccountId: agentLedgerAccount.id,
              entryType: 'DEBIT',
              amount,
              description: 'Agent cash deposit',
            },
            {
              ledgerAccountId: customerLedgerAccount.id,
              entryType: 'CREDIT',
              amount,
              description: `Deposit to ${customerWallet.walletNumber}`,
            },
          ],
        }, tx);

        await ledgerService.createTransaction({
          reference: `${reference}_COMM`,
          description: 'Agent commission',
          entries: [
            {
              ledgerAccountId: platformLedgerAccount.id,
              entryType: 'DEBIT',
              amount: agentCommission,
              description: 'Agent commission',
            },
            {
              ledgerAccountId: agentLedgerAccount.id,
              entryType: 'CREDIT',
              amount: agentCommission,
              description: 'Commission earned',
            },
          ],
        }, tx);

        await tx.walletBalance.update({
          where: { walletId: agent.user.wallet.id },
          data: {
            available: { increment: agentCommission },
            ledger: { increment: agentCommission },
          },
        });

        await tx.walletBalance.update({
          where: { walletId: customerWalletId },
          data: {
            available: { increment: amount },
            ledger: { increment: amount },
          },
        });

        await tx.transaction.create({
          data: {
            reference,
            walletId: customerWalletId,
            typeCode: 'CASH_IN',
            statusCode: 'COMPLETED',
            amount,
            fee: platformFee,
            totalAmount: amount,
            description: `Cash deposit via Agent ${agent.agentCode}`,
            completedAt: new Date(),
            counterparties: {
              create: {
                type: 'CREDIT',
                walletId: agent.user.wallet.id,
              },
            },
          },
        });

        return { reference };
      });

      return { success: true, reference: result.reference };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Cash deposit failed',
      };
    }
  }

  async processCashWithdrawal(
    agentId: string,
    customerWalletId: string,
    amount: number
  ): Promise<{ success: boolean; reference?: string; error?: string }> {
    const reference = `CASH_OUT${Date.now()}${uuidv4().slice(0, 6).toUpperCase()}`;
    const platformFee = 100;
    const agentCommission = 60;

    try {
      const result = await prisma.$transaction(async (tx) => {
        const agent = await tx.agent.findUnique({
          where: { id: agentId },
          include: {
            user: {
              include: {
                wallet: true,
              },
            },
          },
        });

        if (!agent || !agent.user.wallet) {
          throw new Error('Agent wallet not found');
        }

        if (agent.status !== 'ACTIVE') {
          throw new Error('Agent is not active');
        }

        const customerWallet = await tx.wallet.findUnique({
          where: { id: customerWalletId },
          include: { balance: true },
        });

        if (!customerWallet || !customerWallet.balance) {
          throw new Error('Customer wallet not found');
        }

        if (Number(customerWallet.balance.available) < amount + platformFee) {
          throw new Error('Insufficient funds');
        }

        const agentLedgerAccount = await tx.ledgerAccount.findUnique({
          where: { walletId: agent.user.wallet.id },
        });

        const customerLedgerAccount = await tx.ledgerAccount.findUnique({
          where: { walletId: customerWalletId },
        });

        const platformLedgerAccount = await tx.ledgerAccount.findFirst({
          where: { accountNumber: 'LA_PLATFORM' },
        });

        if (!agentLedgerAccount || !customerLedgerAccount || !platformLedgerAccount) {
          throw new Error('Ledger accounts not found');
        }

        await ledgerService.createTransaction({
          reference,
          description: 'Cash Withdrawal via Agent',
          entries: [
            {
              ledgerAccountId: customerLedgerAccount.id,
              entryType: 'DEBIT',
              amount,
              description: `Withdrawal from ${customerWallet.walletNumber}`,
            },
            {
              ledgerAccountId: agentLedgerAccount.id,
              entryType: 'CREDIT',
              amount,
              description: 'Agent cash payout',
            },
          ],
        }, tx);

        await ledgerService.createTransaction({
          reference: `${reference}_FEE`,
          description: 'Withdrawal fee',
          entries: [
            {
              ledgerAccountId: customerLedgerAccount.id,
              entryType: 'DEBIT',
              amount: platformFee,
              description: 'Withdrawal fee',
            },
            {
              ledgerAccountId: platformLedgerAccount.id,
              entryType: 'CREDIT',
              amount: platformFee,
              description: 'Platform fee',
            },
          ],
        }, tx);

        await ledgerService.createTransaction({
          reference: `${reference}_COMM`,
          description: 'Agent commission',
          entries: [
            {
              ledgerAccountId: platformLedgerAccount.id,
              entryType: 'DEBIT',
              amount: agentCommission,
              description: 'Agent commission',
            },
            {
              ledgerAccountId: agentLedgerAccount.id,
              entryType: 'CREDIT',
              amount: agentCommission,
              description: 'Commission earned',
            },
          ],
        }, tx);

        await tx.walletBalance.update({
          where: { walletId: agent.user.wallet.id },
          data: {
            available: { increment: amount + agentCommission },
            ledger: { increment: amount + agentCommission },
          },
        });

        await tx.walletBalance.update({
          where: { walletId: customerWalletId },
          data: {
            available: { decrement: amount + platformFee },
            ledger: { decrement: amount + platformFee },
          },
        });

        await tx.transaction.create({
          data: {
            reference,
            walletId: customerWalletId,
            typeCode: 'CASH_OUT',
            statusCode: 'COMPLETED',
            amount,
            fee: platformFee,
            totalAmount: amount + platformFee,
            description: `Cash withdrawal via Agent ${agent.agentCode}`,
            completedAt: new Date(),
            counterparties: {
              create: {
                type: 'DEBIT',
                walletId: agent.user.wallet.id,
              },
            },
          },
        });

        return { reference };
      });

      return { success: true, reference: result.reference };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Cash withdrawal failed',
      };
    }
  }
}

export const agentService = new AgentService();
