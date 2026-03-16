import { prisma } from '../lib/prisma';
import { v4 as uuidv4 } from 'uuid';
import { Prisma } from '@prisma/client';

export class BillPaymentService {
  async getProviders() {
    return prisma.billProvider.findMany({
      where: { isActive: true },
      include: {
        products: {
          where: { isActive: true },
        },
      },
    });
  }

  async getProviderByCode(code: string) {
    return prisma.billProvider.findUnique({
      where: { code },
      include: {
        products: {
          where: { isActive: true },
        },
      },
    });
  }

  async processPayment(
    walletId: string,
    providerCode: string,
    productCode: string,
    amount: number,
    customerReference: string,
    customerPhone?: string
  ): Promise<{ success: boolean; reference?: string; error?: string }> {
    const reference = `BILL${Date.now()}${uuidv4().slice(0, 6).toUpperCase()}`;
    const fee = 100;

    try {
      const result = await prisma.$transaction(async (tx) => {
        const provider = await tx.billProvider.findUnique({
          where: { code: providerCode },
        });

        if (!provider) {
          throw new Error('Bill provider not found');
        }

        const wallet = await tx.wallet.findUnique({
          where: { id: walletId },
          include: { balance: true },
        });

        if (!wallet || !wallet.balance) {
          throw new Error('Wallet not found');
        }

        if (Number(wallet.balance.available) < amount + fee) {
          throw new Error('Insufficient funds');
        }

        const walletLedgerAccount = await tx.ledgerAccount.findUnique({
          where: { walletId },
        });

        const platformLedgerAccount = await tx.ledgerAccount.findFirst({
          where: { accountNumber: 'LA_PLATFORM' },
        });

        if (!walletLedgerAccount || !platformLedgerAccount) {
          throw new Error('Ledger accounts not found');
        }

        await tx.ledgerTransaction.create({
          data: {
            reference,
            description: `Bill payment to ${provider.name}`,
            status: 'POSTED',
            postedAt: new Date(),
            entries: {
              create: [
                {
                  ledgerAccountId: walletLedgerAccount.id,
                  entryType: 'DEBIT',
                  amount: new Prisma.Decimal(amount + fee),
                  description: `Bill payment - ${customerReference}`,
                },
                {
                  ledgerAccountId: platformLedgerAccount.id,
                  entryType: 'CREDIT',
                  amount: new Prisma.Decimal(amount + fee),
                  description: 'Bill payment received',
                },
              ],
            },
          },
        });

        await tx.walletBalance.update({
          where: { walletId },
          data: {
            available: { decrement: amount + fee },
            ledger: { decrement: amount + fee },
          },
        });

        await tx.billTransaction.create({
          data: {
            providerId: provider.id,
            walletId,
            reference,
            billProductCode: productCode,
            billType: provider.type,
            status: 'COMPLETED',
            amount: new Prisma.Decimal(amount),
            fee: new Prisma.Decimal(fee),
            totalAmount: new Prisma.Decimal(amount + fee),
            customerReference,
            customerPhone,
            processedAt: new Date(),
            completedAt: new Date(),
          },
        });

        return { reference };
      });

      return { success: true, reference: result.reference };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Bill payment failed',
      };
    }
  }
}

export const billPaymentService = new BillPaymentService();
