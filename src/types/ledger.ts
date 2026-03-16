export interface LedgerEntry {
  ledgerAccountId: string;
  entryType: 'DEBIT' | 'CREDIT';
  amount: number;
  currency?: string;
  description?: string;
}

export interface LedgerTransactionRequest {
  reference: string;
  description?: string;
  entries: LedgerEntry[];
  metadata?: Record<string, unknown>;
}

export interface TransferRequest {
  fromWalletId: string;
  toWalletId: string;
  amount: number;
  currency?: string;
  description?: string;
  reference?: string;
  fee?: number;
  feeWalletId?: string;
}

export interface WalletTransactionRequest {
  walletId: string;
  type: string;
  amount: number;
  currency?: string;
  description?: string;
  reference?: string;
  counterparty?: {
    type: string;
    walletId?: string;
    walletNumber?: string;
    name?: string;
    bankCode?: string;
    accountNumber?: string;
  };
  metadata?: Record<string, unknown>;
}

export interface TransactionResult {
  success: boolean;
  transactionId?: string;
  ledgerTransactionId?: string;
  reference?: string;
  error?: string;
}
