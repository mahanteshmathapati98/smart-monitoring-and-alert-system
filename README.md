# Smart Server Monitoring and Alert System

A full-stack, production-style DevOps monitoring platform built with **React (Vite + Tailwind CSS + Recharts)**, **Node.js (Express + WebSockets)**, **MongoDB**, **Python (Statistical Anomaly Detection)**, **Prometheus**, **Alertmanager**, **Grafana**, **Node Exporter**, **Windows Exporter**, **cAdvisor**, **Docker Compose**, and **Jenkins**.

---

## Key Features

- **Real-Time Telemetry via Prometheus HTTP API & WebSockets**: Collects live CPU, RAM, Disk, Network Rx/Tx, and system uptime from Linux (`node_exporter`) and Windows (`windows_exporter`) hosts, refreshing every 5–10 seconds with explicit offline/error reporting (never fabricates fake metrics).
- **Docker Container Monitoring**: Secure backend `dockerode` integration (Docker socket is never exposed to the browser) showing container CPU, RAM, network I/O, uptime, and Admin-only start/stop/restart controls plus unexpected-stop detection.
- **Smart Alert System**: Evaluates threshold rules (`CPU > 80%`, `RAM > 90%`, `Disk > 85%`, `Server Unavailable`, `Container Stopped`) and ingests Prometheus Alertmanager webhooks with automatic recovery resolution, deduplication, cooldowns, and acknowledgement tracking.
- **Email & Telegram Notifications**: Configurable SMTP Email and Telegram Bot notifications with severity filtering and cooldown throttling.
- **Statistical Anomaly Detection (Python)**: Separate rolling-mean/standard-deviation Z-score analyzer (`python-monitor/anomaly_detection.py`) that detects abnormal CPU, memory, and network spikes as advisory warnings distinct from confirmed threshold failures.
- **Reports & Analytics**: Daily, weekly, monthly, and custom date-range performance/uptime summaries generated from stored MongoDB `MonitoringHistory` with **CSV** and **PDF** export.
- **Role-Based Access Control (RBAC) & Security**: JWT authentication, `bcrypt` password hashing, `Admin` / `DevOps Engineer` / `Viewer` roles, Helmet security headers, rate limiting, input validation, and security audit logging.
- **CI/CD Automation**: Complete 9-stage `Jenkinsfile` pipeline covering linting, automated tests, Vite/Node builds, Docker image builds, deployment, and live health checks.

---

## Project Folder Structure

```text
.
├── backend/
│   ├── config/                # Environment & MongoDB connection setup
│   ├── controllers/           # REST API controllers (auth, servers, monitoring, alerts, containers, reports, settings)
│   ├── middleware/            # JWT auth, RBAC authorize, validation, rate limiting, error handling
│   ├── models/                # Mongoose schemas (User, Server, Alert, MonitoringHistory, NotificationSetting, AlertRule, AuditLog, AnomalyEvent)
│   ├── routes/                # Express route definitions
│   ├── services/              # Prometheus, Dockerode, Alert engine, Notification (SMTP/Telegram), WebSocket, Collector, Seed
│   ├── utils/                 # AppError helper
│   ├── app.js                 # Express application + Prometheus /metrics endpoint
│   ├── server.js              # HTTP + WebSocket entrypoint
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── components/        # Reusable UI badges, cards, spinners, empty states, route guards
│   │   ├── context/           # AuthContext & ThemeContext (Dark navy default + Light mode)
│   │   ├── hooks/             # useWebSocket real-time stream hook
│   │   ├── layouts/           # DashboardLayout (Top navbar + 9-item sidebar)
│   │   ├── pages/             # Login, Register, Overview, Servers, Monitoring, Containers, Alerts, Alert Rules, Reports, Settings
│   │   ├── services/          # Axios instance with JWT interceptors
│   │   └── utils/             # Formatters for bytes, bps, uptime, dates
│   ├── nginx.conf
│   └── Dockerfile
├── monitoring/
│   ├── alertmanager/alertmanager.yml
│   ├── exporters/
│   │   ├── windows-exporter-setup.ps1
│   │   └── linux-node-exporter-setup.sh
│   ├── grafana/
│   │   ├── provisioning/
│   │   └── dashboards/smart-server-overview.json
│   └── prometheus/
│       ├── prometheus.yml
│       ├── alert_rules.yml
│       └── targets/servers.json
├── python-monitor/
│   ├── anomaly_detection.py
│   ├── monitor.py
│   ├── requirements.txt
│   └── Dockerfile
├── tests/
│   ├── backend/api.test.js
│   ├── python/test_anomaly_detection.py
│   └── stress-test/
├── docker-compose.yml
├── Jenkinsfile
├── .env.example
└── README.md
```

---

## Environment Variables

Copy `.env.example` to `.env` before starting the stack:

```powershell
Copy-Item .env.example .env
```

| Variable | Description | Default |
|---|---|---|
| `FRONTEND_PORT` | Host port for React Nginx UI | `3000` |
| `BACKEND_PORT` | Host port for Node/Express API | `5000` |
| `MONGO_PORT` | Host port for MongoDB | `27017` |
| `PROMETHEUS_PORT` | Host port for Prometheus | `9090` |
| `ALERTMANAGER_PORT` | Host port for Alertmanager | `9093` |
| `GRAFANA_PORT` | Host port for Grafana (avoids 3000 conflict) | `3001` |
| `CADVISOR_PORT` | Host port for cAdvisor (avoids 8080 Jenkins conflict) | `8085` |
| `PYTHON_MONITOR_PORT` | Host port for Python anomaly detector API | `8001` |
| `JWT_SECRET` | Secret key for signing JWT tokens | *(set strong random value)* |
| `MONGO_URI` | MongoDB connection string | `mongodb://mongoadmin:...@mongodb:27017/smart_monitoring?authSource=admin` |
| `PROMETHEUS_URL` | Prometheus HTTP API base URL | `http://prometheus:9090` |
| `ALERT_WEBHOOK_SECRET` | Shared secret between Python monitor and Backend | *(set strong random value)* |
| `SEED_DEFAULT_ADMIN` | Creates initial Admin account if DB has no users | `true` |
| `DEFAULT_ADMIN_EMAIL` | Initial Admin login email | `admin@monitoring.local` |
| `DEFAULT_ADMIN_PASSWORD` | Initial Admin login password (change immediately!) | `ChangeMe123!` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | Optional SMTP credentials for email alerts | `""` |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Optional Telegram Bot credentials | `""` |

---

## Windows 10 / 11 Setup & Startup (PowerShell)

### Prerequisites
1. Install **Docker Desktop for Windows** and enable **WSL 2** backend (`wsl --install` in Administrator PowerShell, then reboot).
2. Install **Git**, **Node.js 20+**, and **Python 3.11+**.

### Step 1: Install Windows Exporter on the Windows Host
To monitor your actual Windows laptop CPU, RAM, Disk, and Network metrics, open **PowerShell as Administrator** in the repository root and run:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\monitoring\exporters\windows-exporter-setup.ps1
```

Verify metrics at `http://localhost:9182/metrics`.

### Step 2: Configure Environment & Start All Containers
```powershell
Copy-Item .env.example .env
# Edit .env to set strong JWT_SECRET, passwords, and optional SMTP/Telegram credentials
docker compose up -d --build
```

Check running containers:
```powershell
docker compose ps
```

---

## Service Access URLs

| Service | URL | Notes |
|---|---|---|
| **Smart Server Monitoring UI** | `http://localhost:3000` | Sign in with `DEFAULT_ADMIN_EMAIL` / `DEFAULT_ADMIN_PASSWORD` |
| **Backend REST API** | `http://localhost:5000/api/monitoring/health` | Health & dependency status |
| **Grafana** | `http://localhost:3001` | Pre-provisioned Prometheus datasource & dashboard |
| **Prometheus** | `http://localhost:9090` | Targets at `/targets`, rules at `/rules` |
| **Alertmanager** | `http://localhost:9093` | Active alert groups & webhook routing |
| **cAdvisor** | `http://localhost:8085` | Raw container metrics |
| **Linux Node Exporter** | `http://localhost:9100/metrics` | WSL2/Linux host metrics |
| **Windows Exporter** | `http://localhost:9182/metrics` | Windows host metrics |
| **Python Anomaly Service** | `http://localhost:8001/health` | Rolling Z-score analyzer |

---

## Connecting Additional Linux Servers

On any remote Ubuntu/Linux server (e.g., AWS EC2):
```bash
chmod +x monitoring/exporters/linux-node-exporter-setup.sh
./monitoring/exporters/linux-node-exporter-setup.sh
```
Open TCP port `9100` in the server firewall/security group to your monitoring host, then add the server inside the **Servers** page in the web dashboard. Prometheus reloads `monitoring/prometheus/targets/servers.json` automatically every 15 seconds.

---

## Local Development (Without Docker Compose)

If running the backend and frontend directly in local Node.js with local MongoDB:

```powershell
# Terminal 1 - Backend
cd backend
npm install
npm run dev

# Terminal 2 - Frontend
cd frontend
npm install
npm run dev
```

---

## Testing & Validation

### Automated Tests & Linting
```powershell
# Backend linting & Jest + Supertest + MongoMemoryServer integration tests
cd backend
npm run lint
npm test

# Frontend linting & production Vite build
cd ..\frontend
npm run lint
npm run build

# Python anomaly detection unit tests
cd ..
python -m unittest discover -s tests/python -p "test_*.py" -v
```

### Live Alert & Recovery Validation
1. Ensure the stack is running via `docker compose up -d --build` and `windows_exporter` is active.
2. Run the bounded 45-second CPU stress script on Windows:
   ```powershell
   .\tests\stress-test\simulate-cpu-stress.ps1 -DurationSeconds 45
   ```
3. Observe CPU utilization rise above 80% on the **Monitoring** page and verify the `High CPU Utilization` alert appears under **Alerts**.
4. After the 45-second script finishes, confirm the alert automatically transitions to **resolved**.
5. To verify server-down detection, stop the `node-exporter` container (`docker compose stop node-exporter`), confirm the server shows **Offline** and triggers `Server Unavailable`, then start it again (`docker compose start node-exporter`) and verify recovery.

---

## AWS EC2 Deployment Guide

1. **Provision EC2 Instance**: Launch an Ubuntu 24.04 LTS EC2 instance (`t3.medium` or larger recommended for the full Prometheus + Grafana + MongoDB stack).
2. **Configure Security Group**:
   - Allow `22` (SSH) from your IP only.
   - Allow `80`/`443` (or `3000`) for the frontend UI (recommended behind an Nginx/ALB reverse proxy with HTTPS).
   - Restrict `9090`, `9093`, `3001`, `5000`, `27017` to trusted admin IPs or private VPC CIDR.
   - On monitored EC2 worker instances, allow TCP `9100` (`node_exporter`) only from the monitoring server's private IP.
3. **Install Docker & Docker Compose on EC2**:
   ```bash
   sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 git
   sudo usermod -aG docker $USER
   ```
4. **Deploy Application**:
   ```bash
   git clone <your-repo-url> smart-server-monitoring
   cd smart-server-monitoring
   cp .env.example .env
   # Update .env: set strong secrets, CORS_ORIGIN=https://your-domain, VITE_API_URL=https://your-domain/api
   docker compose up -d --build
   ```
5. **Setup Jenkins CI/CD**: Point a Jenkins Multibranch/Pipeline job to the repository's `Jenkinsfile` so every commit runs linting, Jest/Python tests, Docker builds, deployment, and post-deploy health checks.
