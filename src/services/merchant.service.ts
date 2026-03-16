import { prisma } from '../lib/prisma';
import { v4 as uuidv4 } from 'uuid';
import { Prisma } from '@prisma/client';

export class MerchantService {
  async createMerchant(
    userId: string,
    merchantName: string,
    category: string,
    settlementBank?: string,
    settlementAccount?: string
  ): Promise<string> {
    const merchantCode = this.generateMerchantCode();

    const merchant = await prisma.merchant.create({
      data: {
        userId,
        merchantCode,
        merchantName,
        category: category as any,
        status: 'PENDING',
        settlementBank,
        settlementAccount,
      },
    });

    return merchant.id;
  }

  private generateMerchantCode(): string {
    const prefix = 'MCH';
    const random = Math.floor(Math.random() * 1000000)
      .toString()
      .padStart(6, '0');
    return `${prefix}${random}`;
  }

  async getMerchantById(merchantId: string) {
    return prisma.merchant.findUnique({
      where: { id: merchantId },
      include: {
        user: {
          include: {
            profile: true,
            wallet: true,
          },
        },
      },
    });
  }

  async processPayment(
    merchantId: string,
    customerWalletId: string,
    amount: number,
    paymentMethod: string = 'WALLET'
  ): Promise<{ success: boolean; paymentReference?: string; error?: string }> {
    const paymentReference = `PAY${Date.now()}${uuidv4().slice(0, 6).toUpperCase()}`;

    try {
      const result = await prisma.$transaction(async (tx) => {
        const merchant = await tx.merchant.findUnique({
          where: { id: merchantId },
          include: {
            user: {
              include: {
                wallet: true,
              },
            },
          },
        });

        if (!merchant || !merchant.user.wallet) {
          throw new Error('Merchant not found');
        }

        if (merchant.status !== 'ACTIVE') {
          throw new Error('Merchant is not active');
        }

        const customerWallet = await tx.wallet.findUnique({
          where: { id: customerWalletId },
          include: { balance: true },
        });

        if (!customerWallet || !customerWallet.balance) {
          throw new Error('Customer wallet not found');
        }

        if (Number(customerWallet.balance.available) < amount) {
          throw new Error('Insufficient funds');
        }

        const chargePercentage = Number(merchant.chargePercentage);
        const chargeFixed = merchant.chargeFixed ? Number(merchant.chargeFixed) : 0;
        const totalCharge = amount * chargePercentage + chargeFixed;
        const settlementAmount = amount - totalCharge;

        const customerLedgerAccount = await tx.ledgerAccount.findUnique({
          where: { walletId: customerWalletId },
        });

        const merchantLedgerAccount = await tx.ledgerAccount.findUnique({
          where: { walletId: merchant.user.wallet.id },
        });

        const platformLedgerAccount = await tx.ledgerAccount.findFirst({
          where: { accountNumber: 'LA_PLATFORM' },
        });

        if (!customerLedgerAccount || !merchantLedgerAccount || !platformLedgerAccount) {
          throw new Error('Ledger accounts not found');
        }

        await tx.ledgerTransaction.create({
          data: {
            reference: paymentReference,
            description: 'Merchant Payment',
            status: 'POSTED',
            postedAt: new Date(),
            entries: {
              create: [
                {
                  ledgerAccountId: customerLedgerAccount.id,
                  entryType: 'DEBIT',
                  amount: new Prisma.Decimal(amount),
                  description: `Payment to ${merchant.merchantName}`,
                },
                {
                  ledgerAccountId: merchantLedgerAccount.id,
                  entryType: 'CREDIT',
                  amount: new Prisma.Decimal(settlementAmount),
                  description: 'Payment received',
                },
                {
                  ledgerAccountId: platformLedgerAccount.id,
                  entryType: 'CREDIT',
                  amount: new Prisma.Decimal(totalCharge),
                  description: 'Platform charge',
                },
              ],
            },
          },
        });

        await tx.walletBalance.update({
          where: { walletId: customerWalletId },
          data: {
            available: { decrement: amount },
            ledger: { decrement: amount },
          },
        });

        await tx.walletBalance.update({
          where: { walletId: merchant.user.wallet.id },
          data: {
            available: { increment: settlementAmount },
            ledger: { increment: settlementAmount },
          },
        });

        await tx.merchantPayment.create({
          data: {
            merchantId,
            paymentReference,
            amount: new Prisma.Decimal(amount),
            paymentMethod,
            status: 'COMPLETED',
            customerWalletNumber: customerWallet.walletNumber,
            settledAmount: new Prisma.Decimal(settlementAmount),
            feeAmount: new Prisma.Decimal(totalCharge),
            settledAt: new Date(),
          },
        });

        return { paymentReference };
      });

      return { success: true, paymentReference: result.paymentReference };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Payment failed',
      };
    }
  }
}

export const merchantService = new MerchantService();
