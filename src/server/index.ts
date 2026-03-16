import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { walletService } from '../services/wallet.service';
import { agentService } from '../services/agent.service';
import { merchantService } from '../services/merchant.service';
import { billPaymentService } from '../services/bill-payment.service';
import { prisma } from '../lib/prisma';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(helmet());
app.use(cors());
app.use(morgan('dev'));
app.use(express.json());

app.get('/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.post('/api/wallets', async (req: Request, res: Response) => {
  try {
    const { userId, type } = req.body;
    const walletId = await walletService.createWallet(userId, type);
    res.json({ success: true, walletId });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to create wallet',
    });
  }
});

app.get('/api/wallets/:id', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const wallet = await walletService.getWalletById(id);
    if (!wallet) {
      return res.status(404).json({ success: false, error: 'Wallet not found' });
    }
    res.json({ success: true, wallet });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to get wallet',
    });
  }
});

app.get('/api/wallets/number/:walletNumber', async (req: Request, res: Response) => {
  try {
    const walletNumber = String(req.params.walletNumber);
    const wallet = await walletService.getWalletByNumber(walletNumber);
    if (!wallet) {
      return res.status(404).json({ success: false, error: 'Wallet not found' });
    }
    res.json({ success: true, wallet });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to get wallet',
    });
  }
});

app.get('/api/wallets/:id/balance', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const balance = await walletService.getBalance(id);
    res.json({ success: true, balance });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to get balance',
    });
  }
});

app.post('/api/transfers', async (req: Request, res: Response) => {
  try {
    const { fromWalletId, toWalletId, amount, description, fee } = req.body;
    const result = await walletService.transfer({
      fromWalletId,
      toWalletId,
      amount,
      description,
      fee,
    });
    res.json(result);
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Transfer failed',
    });
  }
});

app.post('/api/deposits', async (req: Request, res: Response) => {
  try {
    const { walletId, amount, description } = req.body;
    const result = await walletService.deposit(walletId, amount, description);
    res.json(result);
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Deposit failed',
    });
  }
});

app.post('/api/withdrawals', async (req: Request, res: Response) => {
  try {
    const { walletId, amount, description } = req.body;
    const result = await walletService.withdraw(walletId, amount, description);
    res.json(result);
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Withdrawal failed',
    });
  }
});

app.post('/api/agents', async (req: Request, res: Response) => {
  try {
    const { userId, businessName, location } = req.body;
    const agentId = await agentService.createAgent(userId, businessName, location);
    res.json({ success: true, agentId });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to create agent',
    });
  }
});

app.get('/api/agents/:id', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const agent = await agentService.getAgentById(id);
    if (!agent) {
      return res.status(404).json({ success: false, error: 'Agent not found' });
    }
    res.json({ success: true, agent });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to get agent',
    });
  }
});

app.post('/api/agents/:id/approve', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    await agentService.approveAgent(id);
    res.json({ success: true });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to approve agent',
    });
  }
});

app.post('/api/agents/:agentId/cash-deposit', async (req: Request, res: Response) => {
  try {
    const agentId = String(req.params.agentId);
    const { customerWalletId, amount } = req.body;
    const result = await agentService.processCashDeposit(
      agentId,
      customerWalletId,
      amount
    );
    res.json(result);
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Cash deposit failed',
    });
  }
});

app.post('/api/agents/:agentId/cash-withdrawal', async (req: Request, res: Response) => {
  try {
    const agentId = String(req.params.agentId);
    const { customerWalletId, amount } = req.body;
    const result = await agentService.processCashWithdrawal(
      agentId,
      customerWalletId,
      amount
    );
    res.json(result);
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Cash withdrawal failed',
    });
  }
});

app.post('/api/merchants', async (req: Request, res: Response) => {
  try {
    const { userId, merchantName, category, settlementBank, settlementAccount } = req.body;
    const merchantId = await merchantService.createMerchant(
      userId,
      merchantName,
      category,
      settlementBank,
      settlementAccount
    );
    res.json({ success: true, merchantId });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to create merchant',
    });
  }
});

app.get('/api/merchants/:id', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const merchant = await merchantService.getMerchantById(id);
    if (!merchant) {
      return res.status(404).json({ success: false, error: 'Merchant not found' });
    }
    res.json({ success: true, merchant });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to get merchant',
    });
  }
});

app.post('/api/merchants/:merchantId/pay', async (req: Request, res: Response) => {
  try {
    const merchantId = String(req.params.merchantId);
    const { customerWalletId, amount, paymentMethod } = req.body;
    const result = await merchantService.processPayment(
      merchantId,
      customerWalletId,
      amount,
      paymentMethod
    );
    res.json(result);
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Payment failed',
    });
  }
});

app.get('/api/bills/providers', async (req: Request, res: Response) => {
  try {
    const providers = await billPaymentService.getProviders();
    res.json({ success: true, providers });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to get providers',
    });
  }
});

app.post('/api/bills/pay', async (req: Request, res: Response) => {
  try {
    const { walletId, providerCode, productCode, amount, customerReference, customerPhone } = req.body;
    const result = await billPaymentService.processPayment(
      walletId,
      providerCode,
      productCode,
      amount,
      customerReference,
      customerPhone
    );
    res.json(result);
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Bill payment failed',
    });
  }
});

app.get('/api/transactions', async (req: Request, res: Response) => {
  try {
    const walletId = String(req.query.walletId || '');
    const limit = parseInt(String(req.query.limit || '50'));
    const offset = parseInt(String(req.query.offset || '0'));
    const transactions = await prisma.transaction.findMany({
      where: walletId ? { walletId } : undefined,
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
      include: {
        wallet: true,
        counterparties: true,
      },
    });
    res.json({ success: true, transactions });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to get transactions',
    });
  }
});

app.get('/api/ledger/accounts/:walletId/balance', async (req: Request, res: Response) => {
  try {
    const walletId = String(req.params.walletId);
    const ledgerAccount = await prisma.ledgerAccount.findUnique({
      where: { walletId },
    });

    if (!ledgerAccount) {
      return res.status(404).json({ success: false, error: 'Ledger account not found' });
    }

    const balance = await prisma.ledgerEntry.groupBy({
      by: ['entryType'],
      where: { ledgerAccountId: ledgerAccount.id },
      _sum: {
        amount: true,
      },
    });

    const debit = balance.find(b => b.entryType === 'DEBIT')?._sum.amount || 0;
    const credit = balance.find(b => b.entryType === 'CREDIT')?._sum.amount || 0;

    res.json({
      success: true,
      balance: {
        accountNumber: ledgerAccount.accountNumber,
        debit: Number(debit),
        credit: Number(credit),
        net: Number(credit) - Number(debit),
      },
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to get ledger balance',
    });
  }
});

app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  console.error(err.stack);
  res.status(500).json({
    success: false,
    error: 'Internal server error',
  });
});

app.listen(PORT, () => {
  console.log(`UpPaying API Server running on port ${PORT}`);
});

export default app;
