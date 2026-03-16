import { prisma } from '../lib/prisma';
import { LedgerTransactionRequest, TransactionResult } from '../types/ledger';
import { Prisma, LedgerEntryType } from '@prisma/client';

export class LedgerService {
  async createTransaction(
    request: LedgerTransactionRequest,
    tx?: Prisma.TransactionClient
  ): Promise<string> {
    const client = tx || prisma;

    const totalDebits = request.entries
      .filter(e => e.entryType === 'DEBIT')
      .reduce((sum, e) => sum + e.amount, 0);

    const totalCredits = request.entries
      .filter(e => e.entryType === 'CREDIT')
      .reduce((sum, e) => sum + e.amount, 0);

    if (totalDebits !== totalCredits) {
      throw new Error(
        `Ledger imbalance: Debits (${totalDebits}) != Credits (${totalCredits})`
      );
    }

    const ledgerTransaction = await client.ledgerTransaction.create({
      data: {
        reference: request.reference,
        description: request.description,
        status: 'POSTED',
        postedAt: new Date(),
        entries: {
          create: request.entries.map(entry => ({
            ledgerAccountId: entry.ledgerAccountId,
            entryType: entry.entryType as LedgerEntryType,
            amount: new Prisma.Decimal(entry.amount),
            currency: entry.currency || 'NGN',
            description: entry.description,
          })),
        },
      },
      include: {
        entries: true,
      },
    });

    return ledgerTransaction.id;
  }

  async validateBalance(ledgerAccountId: string): Promise<number> {
    const entries = await prisma.ledgerEntry.findMany({
      where: { ledgerAccountId },
    });

    const debits = entries
      .filter(e => e.entryType === 'DEBIT')
      .reduce((sum, e) => sum + Number(e.amount), 0);

    const credits = entries
      .filter(e => e.entryType === 'CREDIT')
      .reduce((sum, e) => sum + Number(e.amount), 0);

    return credits - debits;
  }

  async getAccountBalance(ledgerAccountId: string): Promise<{
    debit: number;
    credit: number;
    balance: number;
  }> {
    const entries = await prisma.ledgerEntry.findMany({
      where: { ledgerAccountId },
    });

    const debits = entries
      .filter(e => e.entryType === 'DEBIT')
      .reduce((sum, e) => sum + Number(e.amount), 0);

    const credits = entries
      .filter(e => e.entryType === 'CREDIT')
      .reduce((sum, e) => sum + Number(e.amount), 0);

    return {
      debit: debits,
      credit: credits,
      balance: credits - debits,
    };
  }

  async getTransactionEntries(transactionId: string) {
    return prisma.ledgerEntry.findMany({
      where: { ledgerTransactionId: transactionId },
      include: {
        ledgerAccount: true,
      },
    });
  }

  async voidTransaction(transactionId: string): Promise<void> {
    const transaction = await prisma.ledgerTransaction.findUnique({
      where: { id: transactionId },
    });

    if (!transaction) {
      throw new Error('Transaction not found');
    }

    if (transaction.status === 'VOIDED') {
      throw new Error('Transaction already voided');
    }

    await prisma.ledgerTransaction.update({
      where: { id: transactionId },
      data: { status: 'VOIDED' },
    });
  }
}

export const ledgerService = new LedgerService();
