# 🚇 Real-Time Predictive Maintenance and Forecasting for Metro Train Compressors

AI-powered compressor monitoring, anomaly detection, and failure-risk analysis on the MetroPT-3 dataset.

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white" alt="Python">
  <img src="https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white" alt="FastAPI">
  <img src="https://img.shields.io/badge/React-Frontend-61DAFB?logo=react&logoColor=black" alt="React">
  <img src="https://img.shields.io/badge/Machine%20Learning-Predictive%20Maintenance-8A2BE2" alt="Machine Learning">
  <img src="https://img.shields.io/badge/Apache%20Kafka-Streaming-231F20?logo=apachekafka&logoColor=white" alt="Apache Kafka">
  <img src="https://img.shields.io/badge/Docker-Containers-2496ED?logo=docker&logoColor=white" alt="Docker">
</p>

**Project status:** 🚧 In development. See the [roadmap](#-development-roadmap) for what is done and what is planned.

---

## 📌 Overview

Unexpected compressor failures can disrupt metro operations and increase maintenance costs. This project uses the **MetroPT-3 dataset** to detect unusual compressor behaviour, estimate future failure risk, and forecast sensor readings.

The platform combines ML models, a FastAPI backend, a React dashboard, TimescaleDB storage, and a Kafka-based streaming simulation that replays historical sensor data.

## ✨ Key Features

| Feature | Description | Status |
| --- | --- | --- |
| 🔍 Anomaly Detection | Isolation Forest and an LSTM Autoencoder | See roadmap |
| ⚠️ Failure-Risk Prediction | Risk estimates over configurable future horizons | See roadmap |
| 📈 Sensor Forecasting | Forecast signals such as pressure and oil temperature | See roadmap |
| ⚡ Streaming Simulation | Replay historical readings through Apache Kafka | ✅ Working |
| 📊 Monitoring Dashboard | Sensor trends, predictions, and alerts in React | ✅ Working |
| 🔔 Smart Notifications | Maintenance alerts via Slack webhooks | ✅ Working |
| 🧪 Digital Twin Prototype | Simulate sensor changes and compare model outputs | 📋 Planned |
| 🐳 Containerisation | Docker Compose for the full stack | 🚧 Partial (database and Kafka only) |

> Only mark a feature as complete after it has been implemented and tested.

## 🏗️ System Architecture

```mermaid
flowchart TB
    A[("📁 MetroPT-3 Dataset<br/>CSV Sensor Data")] --> B["🧹 Data Processing<br/>Pandas · NumPy"]
    B --> C["⚙️ Feature Engineering"]
    C --> D["🤖 Anomaly Detection<br/>Isolation Forest · LSTM Autoencoder"]
    C --> E["📈 Failure Prediction<br/>Random Forest · XGBoost"]
    C --> F["🔮 Sensor Forecasting<br/>Prophet · Optional N-BEATS"]

    A --> G["⚡ Kafka Producer<br/>Historical Data Replay"]
    G --> H["📨 Kafka Consumer"]
    H --> I[("🗄️ TimescaleDB<br/>Time-Series Storage")]
    H --> D
    H --> E
    H --> F

    D --> J["🚀 FastAPI Backend"]
    E --> J
    F --> J
    I <--> J

    J --> K["🖥️ React Dashboard<br/>Recharts"]
    J --> L["🔔 Alert Service"]
    L --> M["💬 Slack Webhook"]

    classDef source fill:#e8f1ff,stroke:#356ac3,color:#152b4a
    classDef ml fill:#f1e8ff,stroke:#805ad5,color:#29154d
    classDef infra fill:#e6fffa,stroke:#319795,color:#123b3a
    classDef ui fill:#fff4df,stroke:#d69e2e,color:#4a3410
    class A source
    class D,E,F ml
    class G,H,I infra
    class J,K,L,M ui
```

### 🔄 Data Flow

1. Load and inspect historical MetroPT-3 sensor readings.
2. Clean timestamps, handle missing values, and engineer features.
3. Run anomaly detection, failure-risk prediction, and forecasting.
4. Replay historical readings through Kafka to simulate streaming.
5. Store time-series readings and model outputs in TimescaleDB.
6. Serve readings and predictions through FastAPI.
7. Display results in React and send configured alerts through Slack.

> **Important:** Kafka replay simulates live ingestion. It does not connect to an actual metro train.

## 🧰 Technology Stack

| Category | Tools |
| --- | --- |
| Programming | Python, JavaScript |
| Data Processing | Pandas, NumPy |
| Machine Learning | Scikit-learn, PyTorch, XGBoost |
| Forecasting | Prophet, optionally N-BEATS |
| Backend | FastAPI, Uvicorn |
| Frontend | React, Vite, Recharts, Axios |
| Streaming | Apache Kafka |
| Database | PostgreSQL, TimescaleDB |
| Notifications | Slack Incoming Webhooks |
| DevOps | Docker, Docker Compose |
| Testing | Pytest |
| Version Control | Git, GitHub |

## 📂 Dataset

**MetroPT-3, UCI Machine Learning Repository:** [dataset page](https://archive.ics.uci.edu/dataset/791/metropt+3+dataset)

The dataset contains approximately:

- **1.5 million** sensor records
- **15** sensor signals (**7 analog** and **8 digital**)
- **4 documented** air-leak failure events

### Example Sensors

| Sensor | Description |
| --- | --- |
| `TP2` | Pressure measurement |
| `TP3` | Pressure measurement |
| `Oil_temperature` | Oil temperature |
| `Motor_current` | Compressor motor current |
| `COMP` | Digital compressor operating signal |
| `Pressure_switch` | Digital pressure-switch signal |

Failure labels are derived from documented failure intervals. Verify these intervals against the original dataset documentation before training or evaluating models.

## 📁 Project Structure

```text
.
├── backend/          # FastAPI app
├── frontend/         # React + Vite dashboard
├── infra/            # docker-compose.yml (TimescaleDB, Kafka)
├── scripts/          # Data loading and prediction backfill
├── notebooks/        # EDA and experiments
├── data/
│   ├── raw/          # Original CSV (not committed)
│   └── processed/    # Parquet and failure intervals (not committed)
├── requirements.txt
└── .env.example
```

Adjust this tree to match your actual repository layout.

## 🚀 Getting Started

### Prerequisites

- Python 3.11 or 3.12
- Git
- Node.js LTS
- Docker Desktop
- VS Code (recommended)

### 1. Clone the repository

```bash
git clone https://github.com/<your-username>/metropt-predictive-maintenance.git
cd metropt-predictive-maintenance
```

Replace `<your-username>` with your GitHub username.

### 2. Create a Python environment and install dependencies

**Windows PowerShell:**

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

### 3. Download the dataset

Place the downloaded CSV at:

```text
data/raw/MetroPT3(AirCompressor).csv
```

Keep raw and processed dataset files out of version control.

### 4. Explore the data (optional)

Open `notebooks/01_eda.ipynb`, select your `.venv` kernel, and run the cells.

### 5. Configure and start TimescaleDB and Kafka

Copy `.env.example` to `.env`, set your own database password and matching `DATABASE_URL`, and optionally add your own Slack incoming webhook as `SLACK_WEBHOOK_URL`. Never commit `.env`.

```powershell
docker compose -f infra/docker-compose.yml up -d timescaledb kafka
```

### 6. Load data and start the API

The project expects `data/processed/metropt3.parquet` and `data/processed/failures.json` to exist.

```powershell
python scripts/load_sensors.py
python scripts/backfill_predictions.py --no-lstm
uvicorn backend.main:app --reload
```

The API runs at `http://127.0.0.1:8000`, with interactive docs at `http://127.0.0.1:8000/docs`.

### 7. Start the dashboard

In another PowerShell window:

```powershell
cd frontend
npm install
npm run dev
```

Open the Vite URL shown in the terminal.

## ▶️ Running a Failure Simulation

Click **Simulate** beside a known failure in the dashboard to replay only that failure interval through an isolated Kafka topic and consumer.

- The API starts the consumer automatically.
- The dashboard clock follows the newest reading written by the consumer and shows all sensor signals.
- The consumer scores each completed window and sends sustained alerts to Slack when `SLACK_WEBHOOK_URL` is configured.

**Before you start:**

- Simulation controls are for local development only.
- Start Docker, the database, Kafka and the API first.
- The API checks that the broker is reachable and starts an isolated consumer before clearing anything.

**What gets cleared:** the dashboard asks for confirmation before clearing readings, predictions, and alert history in the selected interval. The original parquet file is preserved, and the consumer rebuilds the database records during replay. If you stop early, that interval stays partially reloaded. Run the same simulation again to finish it.

## 🔌 API Endpoints

| Method | Endpoint | Purpose | Status |
| --- | --- | --- | --- |
| `GET` | `/health` | Check API status | ✅ |
| `GET` | `/sensors` | Retrieve sensor readings | ✅ |
| `GET` | `/predictions` | Retrieve anomaly and failure-risk outputs | ✅ |
| `GET` | `/forecast` | Retrieve sensor forecasts | ✅ |
| `GET` | `/alerts` | Retrieve alert history | ✅ |
| `GET` | `/health-index` | Retrieve equipment health summary | 📋 Planned |
| `POST` | `/whatif` | Evaluate a simulated sensor scenario | 📋 Planned |
| `POST` | `/simulation/start` | Reset and replay a confirmed local interval | ✅ Local only |
| `GET` | `/simulation/status` | Check replay publisher status | ✅ Local only |
| `POST` | `/simulation/stop` | Stop the replay publisher | ✅ Local only |

## 🗺️ Development Roadmap

Tick or untick these to match the current state of your repository.

- [x] Set up the project environment and repository
- [x] Complete exploratory data analysis
- [x] Validate failure intervals and prepare labels
- [ ] Implement Isolation Forest anomaly detection
- [ ] Develop and evaluate an LSTM Autoencoder
- [ ] Train and evaluate failure-risk models
- [ ] Implement sensor forecasting
- [ ] Build reusable feature-processing and inference modules
- [x] Integrate FastAPI and TimescaleDB
- [x] Implement Kafka historical data replay
- [x] Build the React monitoring dashboard
- [x] Integrate Slack alerts and alert history
- [ ] Prototype the digital twin and what-if simulation
- [ ] Add tests and full-stack Docker configuration
- [ ] Add verified results, screenshots, and a demo
- [ ] Explore cloud deployment and Kubernetes

## 📊 Model Evaluation

Because compressor failures are rare, accuracy alone is not sufficient.

| Component | Metrics |
| --- | --- |
| Anomaly Detection | Precision, Recall, F1-score, PR-AUC, false-alarm episodes |
| Failure Prediction | Precision, Recall, F1-score, PR-AUC, detection lead time |
| Forecasting | MAE, sMAPE, prediction-interval coverage |
| Streaming | Throughput, processing latency, failed-message count |
| API | Response latency, endpoint tests, error handling |

Use chronological, failure-aware validation to reduce data leakage. Report the test period, thresholds, and limitations with the results.

> **No model-performance figures are claimed until experiments have been run and verified.**

## 🖼️ Screenshots & Demo

Add real screenshots here as they become available.

| Screenshot | Status |
| --- | --- |
| Dashboard Overview | Coming soon |
| Anomaly Detection | Coming soon |
| Failure-Risk Prediction | Coming soon |
| Sensor Forecasting | Coming soon |
| Alert History | Coming soon |

## ⚠️ Limitations

- The dataset contains only four documented failure events, limiting evaluation reliability.
- Results may not generalise to other trains or compressor systems.
- Historical replay simulates streaming; it is not a live train connection.
- Normal compressor operating cycles may resemble anomalies.
- Failure-risk scores are estimates, not guaranteed probabilities.
- Digital-twin outputs and remaining-useful-life estimates are experimental.
- Maintenance recommendations require validation by qualified engineering personnel.

## 🔐 Security

- Never commit `.env` files, database credentials, or Slack webhook URLs.
- Exclude raw data, generated files, and virtual environments from Git.
- Use environment variables or a secret manager for sensitive configuration.
- Protect deployed APIs and databases with authentication and network security.
- The simulation endpoints are for local development only and must not be exposed publicly.

## 📚 References

- [MetroPT-3 Dataset (UCI)](https://archive.ics.uci.edu/dataset/791/metropt+3+dataset)
- [Scikit-learn](https://scikit-learn.org/stable/)
- [PyTorch](https://pytorch.org/docs/stable/)
- [FastAPI](https://fastapi.tiangolo.com/)
- [Apache Kafka](https://kafka.apache.org/documentation/)
- [TimescaleDB](https://docs.timescale.com/)
- [React](https://react.dev/)
- [Docker](https://docs.docker.com/)

## 👨‍💻 Author

**Tanmay Nikhare**
GitHub: [tanmaynikhre45](https://github.com/tanmaynikhre45) (verify this username spelling)

---

*Built for learning, experimentation, and portfolio demonstration. This project is not a replacement for professional railway maintenance procedures or safety-critical engineering systems.*