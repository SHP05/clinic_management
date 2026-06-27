# 🏥 VaidyaDesk — Multi-tenant Clinic SaaS for AYUSH Doctors

> Production-grade clinic management SaaS built for BHMS, BAMS, Ayurveda & Homeopathy doctors in Tier 2/3 India.

[![CI/CD](https://github.com/your-org/vaidyadesk/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/your-org/vaidyadesk/actions)

---

## 🎯 What is VaidyaDesk?

VaidyaDesk is a **multi-tenant SaaS** platform designed specifically for AYUSH (Ayurveda, Yoga, Unani, Siddha, Homeopathy) doctors in small towns and villages of India. It replaces paper registers, handwritten prescriptions, and WhatsApp-based appointment management with a clean, fast, offline-capable digital system.

**Target audience:** BHMS & BAMS doctors in Tier 2/3 cities and villages  
**Pricing:** ₹999–₹4,499/year (designed for sub-₹100/month affordability)

---

## 🏗️ Architecture

```
vaidyadesk/
├── apps/
│   ├── api/          # Node.js + Express backend (REST API + Socket.io)
│   └── web/          # Next.js 15 frontend (App Router + PWA)
├── packages/
│   ├── database/     # Prisma ORM + PostgreSQL schema
│   └── shared/       # Shared TypeScript types and utilities
└── .github/
    └── workflows/    # GitHub Actions CI/CD
```

### Tech Stack

| Layer         | Technology                                    |
|---------------|-----------------------------------------------|
| Frontend      | Next.js 15, TypeScript, TailwindCSS, ShadCN   |
| State         | Zustand, TanStack Query                       |
| Backend       | Node.js, Express.js, TypeScript               |
| Database      | PostgreSQL 16, Prisma ORM                     |
| Cache         | In-memory (built-in)                          |
| Real-time     | Socket.io                                     |
| Auth          | JWT (access + refresh), OTP via email         |
| File storage  | Cloudinary                                    |
| Payments      | Razorpay                                      |
| Email         | Nodemailer (SMTP)                             |
| DevOps        | GitHub Actions                                |

---

## ✨ Key Features

- **Digital Prescription Engine** — BHMS-specific with Kent's Repertory, potency management, A5 print
- **Digital Kent's Repertory** — 30 chapters, repertorization algorithm, remedy scoring
- **OPD Token Queue** — Live queue management with Socket.io real-time updates
- **Patient Management** — UHID generation, vitals tracking, medical history, timeline
- **WhatsApp-ready** — All notifications structured for WhatsApp Business API
- **Multi-tenant** — Complete data isolation per clinic with row-level tenancy
- **Subscription billing** — Razorpay integration with plan management
- **PWA** — Installable on Android, works offline for critical operations
- **RBAC** — Super Admin / Clinic Admin / Doctor / Receptionist / Pharmacist roles
- **Analytics** — Dashboard, appointment trends, patient growth, top diagnoses

---

## 🚀 Quick Start (Development)

### Prerequisites
- Node.js ≥ 20
- pnpm ≥ 9
- PostgreSQL 16 (running locally or remotely)

### 1. Clone and install
```bash
git clone https://github.com/your-org/vaidyadesk.git
cd vaidyadesk
cp .env.example .env
# Update DATABASE_URL in .env with your PostgreSQL connection string
pnpm install
```

### 2. Setup database
```bash
pnpm db:migrate
pnpm db:seed
```

### 3. Start development servers
```bash
pnpm dev
# API  → http://localhost:5000
# Web  → http://localhost:3000
# Docs → http://localhost:5000/api-docs
```

### Default super admin
```
Email:    admin@vaidyadesk.in
Password: SuperAdmin@123
```

---

## 🌐 Production Deployment

### 1. Configure environment
```bash
cp .env.example .env.production
# Fill in all production values (DATABASE_URL, JWT secrets, SMTP, etc.)
```

### 2. Build and start
```bash
pnpm build
pnpm start
```

---

## 📊 API Endpoints

| Module        | Base path              | Endpoints |
|---------------|------------------------|-----------|
| Auth          | `/api/v1/auth`         | 14        |
| Patients      | `/api/v1/patients`     | 7         |
| Appointments  | `/api/v1/appointments` | 8         |
| Prescriptions | `/api/v1/prescriptions`| 12        |
| Repertory     | `/api/v1/prescriptions/repertory` | 4 |
| Analytics     | `/api/v1/analytics`    | 7         |
| Inventory     | `/api/v1/inventory`    | 7         |
| Clinic        | `/api/v1/clinic`       | 7         |
| Subscription  | `/api/v1/subscription` | 6         |
| Super Admin   | `/api/v1/admin`        | 9         |
| **Total**     |                        | **81**    |

Full API docs: `http://localhost:5000/api-docs`

---

## 🧪 Testing

```bash
# Unit tests
pnpm test:unit

# Integration tests (requires running DB)
pnpm test:integration

# All tests with coverage
pnpm test
```

---

## 📁 Subscription Plans

| Plan          | Price/year | Target          |
|---------------|------------|-----------------|
| Village       | ₹999       | Villages        |
| Tier 3        | ₹2,499     | Small towns     |
| Tier 2        | ₹4,499     | District cities |

---

## 🗺️ Roadmap

- [ ] WhatsApp Business API integration (Interakt)
- [ ] ABHA / Ayushman Bharat health ID integration
- [ ] Hindi / Gujarati / Marathi UI localization
- [ ] Mobile Android app (React Native)
- [ ] Lab report sharing with QR codes
- [ ] Tally accounting export
- [ ] Multi-language prescription templates

---

## 📄 License

MIT License — see [LICENSE](LICENSE)

---

**Built with ❤️ for India's AYUSH doctors · vaidyadesk.in**
