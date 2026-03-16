# Active Context: UpPaying Fintech Platform

## Current State

**Project Status**: ✅ Production-grade fintech platform under development

UpPaying is a micro-banking and digital wallet platform built with:
- Backend: Node.js + Express + TypeScript
- Database: PostgreSQL with Prisma ORM
- Architecture: Microservices-ready with double-entry ledger

## Recently Completed

- [x] Complete PostgreSQL database schema (70+ tables) in Prisma
- [x] Double-entry ledger system with ACID transactions
- [x] Wallet service (create, transfer, deposit, withdraw)
- [x] Agent banking service (cash deposit/withdrawal, commission)
- [x] Merchant payment service
- [x] Bill payment service
- [x] Express REST API server

## Database Modules (70+ tables)

| Module | Tables | Key Tables |
|--------|--------|------------|
| User & Identity | 6 | users, user_profiles, user_sessions, api_keys, otps |
| Wallet System | 4 | wallets, wallet_balances, wallet_limits |
| Ledger (Double-Entry) | 3 | ledger_accounts, ledger_transactions, ledger_entries |
| Transactions | 7 | transactions, transaction_types, reversals |
| Agent Banking | 4 | agents, agent_wallets, agent_commissions, agent_locations |
| Merchant System | 4 | merchants, merchant_payments, merchant_qr_codes |
| POS Devices | 2 | pos_devices, pos_transactions |
| Bill Payments | 3 | bill_providers, bill_products, bill_transactions |
| KYC & Compliance | 3 | kyc_levels, kyc_documents, kyc_verifications |
| Fraud & Risk | 4 | fraud_rules, fraud_alerts, risk_scores |
| Notifications | 4 | notifications, templates, sms_logs, email_logs |
| Audit & Logs | 3 | audit_logs, activity_logs, login_attempts |
| System Config | 8 | system_configs, banks, webhooks, rate_limits |

## Key Architecture

### Double-Entry Ledger (CRITICAL)
Every financial transaction creates balanced debit/credit entries:
```
DEBIT:  User A Wallet    -100
CREDIT: User B Wallet   +100
```

### API Endpoints
- `POST /api/wallets` - Create wallet
- `GET /api/wallets/:id` - Get wallet
- `GET /api/wallets/:id/balance` - Get balance
- `POST /api/transfers` - Transfer between wallets
- `POST /api/deposits` - Deposit funds
- `POST /api/withdrawals` - Withdraw funds
- `POST /api/agents` - Create agent
- `POST /api/agents/:id/cash-deposit` - Agent cash deposit
- `POST /api/agents/:id/cash-withdrawal` - Agent cash withdrawal
- `POST /api/merchants` - Create merchant
- `POST /api/merchants/:id/pay` - Merchant payment
- `POST /api/bills/pay` - Bill payment
- `GET /api/transactions` - List transactions

## Current Focus

The core backend services are implemented. Next steps:
1. Add authentication (JWT + OTP)
2. Add KYC verification flow
3. Add fraud detection rules
4. Add webhook system
5. Add Redis queues for async processing
6. Create Docker deployment

## Session History

| Date | Changes |
|------|---------|
| 2026-03-16 | Initial UpPaying implementation with 70+ table schema, double-entry ledger, wallet/agent/merchant services |
