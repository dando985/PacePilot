# PacePilot

PacePilot is a RAG-powered running and fitness application for generating training plans, recording workouts, and asking questions about training. It combines an athlete's saved profile and workout history with guidance retrieved from running and fitness documents.

The frontend is built with React and TypeScript. A Java and Spring Boot backend manages accounts, training data, and the retrieval-augmented generation pipeline. PostgreSQL stores application data, while Ollama runs the embedding and language models locally.

## Features

- **Account management:** registration, session-based login and logout, password changes, and account deletion.
- **Athlete profiles:** experience level, birth date, weight, gender, and preferred weight units, with one profile per account.
- **Personalized training plans:** generate workouts using a fitness goal, date range, weekly availability, preferred distance unit, and recent training history.
- **Plan organization:** view, rename, archive, restore, and delete saved plans.
- **Workout tracking:** record completion dates, distance, duration, steps, calories, average heart rate, and notes. Logs can be edited or deleted.
- **Training dashboard:** today's scheduled workouts, weekly charts, recorded totals, pace, training consistency, and plan completion summaries.
- **Training assistant:** ask questions using profile data, an optional selected plan, completed workouts, and retrieved document passages with numbered sources.

## Technology stack

| Area | Technologies | Role |
| --- | --- | --- |
| Frontend | React 19, TypeScript 7 | Feature components, forms, application state, and typed API models |
| Frontend tooling | Vite 8, npm, Oxlint | Development server, builds, dependency management, and linting |
| Charts and styling | Recharts 3, CSS | Weekly training visualizations and application styling |
| Backend | Java 21, Spring Boot 4.1.1, Spring MVC | REST API, dependency injection, and application services |
| Security | Spring Security | Session authentication, password hashing, CSRF protection, and access rules |
| Persistence | Spring Data JPA, Hibernate, PostgreSQL 18 | Relational storage and entity mapping |
| Database migrations | Flyway | Versioned schema changes |
| Model runtime | Ollama | Local embedding and chat model inference |
| Default models | `embeddinggemma`, `llama3.2:3b` | Semantic embeddings and text/structured generation |
| Document processing | Apache PDFBox 3, custom Markdown loaders and chunker | Extract and split training knowledge |
| Testing | JUnit, Mockito, Spring Test, Testcontainers | Service behavior, security requests, and application context checks |
| Build and local infrastructure | Maven Wrapper, Docker Desktop, Docker Compose, Caddy | Backend builds and a containerized stack that serves React and the API from one address |

Backend versions are declared in [`pom.xml`](pom.xml); frontend dependency ranges are declared in [`frontend/package.json`](frontend/package.json) and resolved in its lockfile.

## Architecture

PacePilot has a single Spring Boot backend organized by feature. Controllers handle HTTP requests, application services coordinate work, domain records enforce training rules, and repository implementations map between domain objects and JPA entities. The React frontend follows a similar feature-based structure.

```mermaid
flowchart TD
    UI["React and TypeScript UI"] -->|"/api requests"| API["Spring MVC and Spring Security"]
    API --> Services["Application services and domain rules"]
    Services --> Repositories["JPA repositories and adapters"]
    Repositories --> Database[("PostgreSQL")]
    Services --> Retrieval["Semantic retrieval"]
    Documents["Markdown and PDF loading and chunking"] --> Index["In-memory embedding index"]
    Retrieval --> Index
    Index -->|"Embed document chunks"| Ollama["Ollama models"]
    Retrieval -->|"Embed queries"| Ollama
    Services -->|"Generate answers or workout JSON"| Ollama
```

### Backend modules

All backend modules live under `src/main/java/com/dando/pacepilot/`.

| Module | Responsibility |
| --- | --- |
| `account` | Account registration, credentials, authenticated identity, sessions, and security configuration |
| `athlete` | Athlete profiles and account ownership checks |
| `trainingplan` | Plan APIs, generation, goals, weeks, planned workouts, validation, and persistence |
| `workoutlog` | Completion records, optional workout measurements, and ownership validation |
| `assistant` | Coaching questions, application context, prompt construction, and answer sources |
| `knowledge` | Markdown/PDF loading, document metadata, and section-aware chunking |
| `ai` | Embedding and generation interfaces, Ollama adapters, semantic indexing, and cosine similarity retrieval |
| `shared` | Shared domain types such as distance and weight units |
| `health` | Application health response |

The AI interfaces—`EmbeddingProvider`, `TextGenerationProvider`, `StructuredGenerationProvider`, and `SemanticRetriever`—keep application services independent of the Ollama HTTP implementation. Ollama adapters use Spring's `RestClient`.

### Frontend structure

| Directory | Responsibility |
| --- | --- |
| `frontend/src/app/` | Application shell, navigation, session state, and feature composition |
| `frontend/src/features/` | Account, athlete, dashboard, training plan, workout log, and assistant features |
| `frontend/src/shared/api/` | Shared HTTP client, CSRF tokens, API errors, and session-expiry handling |
| `frontend/src/shared/types/` | Types shared across features |
| `frontend/src/styles/` | Global styles |

Feature folders contain their own components, API functions, types, and calculation utilities where needed. Plan progress and weekly dashboard metrics are calculated in TypeScript from saved plans and workout logs. The assistant prompt builder also calculates plan progress in Java before sending application facts to the model.

### Data model

An account can own one athlete profile. An athlete can have multiple training plans, each containing training weeks and planned workouts. A workout log records completion of a planned workout, with optional actual measurements and notes.

Flyway migrations in `src/main/resources/db/migration/` define the schema, foreign keys, ownership constraints, and optional metrics. Hibernate validates the migrated schema at startup.

## How RAG works

### Document ingestion and retrieval

1. At backend startup, document loaders read Markdown and PDF resources from `src/main/resources/knowledge/`.
2. Markdown headings define sections. PDFBox extracts PDF text and preserves page numbers as section metadata.
3. The chunker splits sections into chunks of up to 2,000 characters, with approximately 200 characters of overlap and a preference for natural text boundaries.
4. On the first semantic search, `SemanticIndexService` requests document embeddings from Ollama and caches them in memory.
5. Each search embeds its query, calculates cosine similarity against the cached chunks, filters by the configured minimum score, and returns the highest-scoring matches.

PostgreSQL persists accounts and training records. Document embeddings are held in the backend process and rebuilt after a restart when another search is made. The first AI request can therefore take longer while document embeddings are created.

### Training assistant

The assistant retrieves up to six relevant passages and combines them with the athlete profile. When a plan is selected, it also receives the plan, workout logs, and a calculated progress summary. The prompt distinguishes saved application facts from general training guidance, and the response includes numbered source records for the retrieved passages.

An empty retrieval result still allows saved application facts to be included in the prompt. Guidance without supporting passages is identified as a limitation in the assistant's instructions.

### Training plan generation

Plan generation retrieves up to three relevant passages and includes recorded workouts from the most recent 28 days as training context, including logs associated with archived plans.

The backend assigns training dates from the requested date range and weekly availability. The model supplies workout choices, numeric targets, and optional coaching comments through JSON schema-constrained output. Java parses and validates that output, retries a rejected payload once with validation feedback, converts distance targets to the requested unit, inserts rest days, and validates the final domain model before saving it.

The generation request fails when no relevant training passages are retrieved. Structured output uses a separate token budget from assistant answers.

## Run locally

### Docker Desktop on Windows

Start Docker Desktop in Linux container mode and run the commands from the repository root in PowerShell. The services are defined in [`compose.prod.yml`](compose.prod.yml). Caddy serves the React frontend and forwards `/api` requests to Spring Boot at the same address.

#### 1. Configure the local stack

If you don't already have a `.env` file, copy the [`.env.example`](.env.example) template.

```powershell
if (-not (Test-Path -LiteralPath .\.env)) {
    Copy-Item -LiteralPath .\.env.example -Destination .\.env
}
```

Set `PACEPILOT_DB_PASSWORD` to a unique password in `.env`. These values bind Caddy to your computer and allow session cookies during local HTTP testing.

```dotenv
PACEPILOT_SITE_ADDRESS=http://localhost
PACEPILOT_BIND_ADDRESS=127.0.0.1
PACEPILOT_SECURE_COOKIES=false
```

Keep `.env` out of Git. The `--quiet` check validates the configuration without printing the database password.

```powershell
docker compose -f compose.prod.yml config --quiet
```

#### 2. Build the application images

```powershell
docker build --progress=plain -f .\Dockerfile -t pacepilot-backend .
docker build --progress=plain -t pacepilot-frontend .\frontend
```

The [backend Dockerfile](Dockerfile) builds the Spring Boot JAR and bundles the training documents and Flyway migrations. The [frontend Dockerfile](frontend/Dockerfile) builds the Vite bundle and copies it into the Caddy image. The `./frontend` build context uses the frontend's own `.dockerignore`.

#### 3. Start PostgreSQL and download the Ollama models

```powershell
docker compose -f compose.prod.yml up -d --wait postgres ollama
docker compose -f compose.prod.yml exec ollama ollama pull embeddinggemma
docker compose -f compose.prod.yml exec ollama ollama pull llama3.2:3b
docker compose -f compose.prod.yml exec ollama ollama list
```

`embeddinggemma` creates embeddings for retrieval, and `llama3.2:3b` generates coaching answers and training plans. Downloading them through the Ollama container stores them in the `ollama-data` volume, so they are available when you restart the stack.

#### 4. Start Spring Boot and Caddy

```powershell
docker compose -f compose.prod.yml up -d --no-build --pull never backend frontend
docker compose -f compose.prod.yml ps
```

This starts the images you built locally and mounts the [Caddyfile](Caddyfile). Flyway applies database migrations as Spring Boot starts. Once the backend has started, open [http://localhost](http://localhost), register an account, and create an athlete profile. The Docker stack has a separate database volume from the development setup below.

To verify the API route through Caddy, run the following command. It should return HTTP `200`.

```powershell
(Invoke-WebRequest -UseBasicParsing http://localhost/api/auth/csrf).StatusCode
```

If the app or API is unavailable, inspect the Spring Boot and Caddy logs.

```powershell
docker compose -f compose.prod.yml logs --tail 80 backend frontend
```

#### Stop, resume, or rebuild

- Stop the stack with `docker compose -f compose.prod.yml stop`.
- Resume the existing containers with `docker compose -f compose.prod.yml start`. PostgreSQL data and downloaded models persist in named volumes.
- After changing the backend or frontend, rebuild the affected image in step 2 and rerun step 4 to start the updated image.

## Run services separately for development

### Prerequisites

- JDK 21.
- Node.js 22.12 or newer and npm.
- Docker with Docker Compose.
- Ollama installed locally.

The Maven Wrapper is included, so a separate Maven installation is optional. Docker Compose starts PostgreSQL; the backend, frontend, and Ollama run as separate processes.

### 1. Start PostgreSQL

From the repository root:

```bash
docker compose up -d postgres
```

The included Compose configuration exposes PostgreSQL on `127.0.0.1:5432` and persists its data in a named volume.

### 2. Start Ollama and download the models

Start the Ollama server if it is not already running:

```bash
ollama serve
```

In another terminal, download the configured models:

```bash
ollama pull embeddinggemma
ollama pull llama3.2:3b
```

The backend connects to Ollama at `http://localhost:11434` by default.

### 3. Start the backend

From the repository root:

```bash
./mvnw spring-boot:run
```

On Windows PowerShell:

```powershell
.\mvnw.cmd spring-boot:run
```

The backend runs at `http://localhost:8080`. Flyway applies database migrations during startup.

### 4. Start the frontend

In another terminal:

```bash
cd frontend
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies `/api` requests to the backend on port 8080.

Register an account, create an athlete profile, and generate a training plan. You can then record workouts, inspect your dashboard, and ask the training assistant questions with or without selecting a plan.

## Configuration

Backend settings are defined in [`application.properties`](src/main/resources/application.properties).

| Setting | Default | Purpose |
| --- | --- | --- |
| `pacepilot.ollama.base-url` | `http://localhost:11434` | Ollama server |
| `pacepilot.ollama.embedding-model` | `embeddinggemma` | Document and query embeddings |
| `pacepilot.ollama.chat-model` | `llama3.2:3b` | Assistant answers and workout generation |
| `pacepilot.ollama.max-output-tokens` | `300` | Assistant response token budget |
| `pacepilot.generation.structured.max-output-tokens` | `8192` | Structured workout response token budget |
| `pacepilot.retrieval.minimum-similarity` | `0.50` | Minimum cosine similarity for retrieved passages |

The datasource supports these explicit environment variable overrides:

| Environment variable | Local default |
| --- | --- |
| `PACEPILOT_DB_URL` | `jdbc:postgresql://localhost:5432/pacepilot` |
| `PACEPILOT_DB_USERNAME` | `user` |
| `PACEPILOT_DB_PASSWORD` | `password` |

These defaults match the included local development Compose configuration. Update both the database and datasource configuration when changing credentials.

To extend the knowledge base, add `.md` or text-based `.pdf` files directly to `src/main/resources/knowledge/` and restart the backend. Use a `#` document title and `##` section headings for Markdown files. Scanned PDFs need OCR before their text can be extracted.

## Authentication and API conventions

Spring Security authenticates users through a server-side session and stores passwords using its delegating password encoder. Service-level ownership checks restrict profiles, plans, and logs to the signed-in account. Password changes and account deletion sign out the current session and expire the account's other registered sessions.

The frontend sends same-origin session credentials and fetches a CSRF token before requests that change state. Login submits form-encoded `email` and `password`; application request bodies otherwise use JSON.

Selected API routes:

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/auth/csrf` | Obtain a CSRF token |
| `POST` | `/api/auth/register` | Register an account |
| `POST` | `/api/auth/login` | Sign in |
| `POST` | `/api/auth/logout` | Sign out |
| `GET` | `/api/auth/me` | Read the signed-in account |
| `PUT` | `/api/auth/password` | Change the current password |
| `DELETE` | `/api/auth/me` | Delete the current account |
| `POST` | `/api/athletes` | Create an athlete profile |
| `GET` | `/api/athletes/me` | Read the current athlete profile |
| `POST` | `/api/athletes/{athleteId}/training-plans/generate` | Generate and save a plan |
| `GET` | `/api/athletes/{athleteId}/training-plans` | List an athlete's plans |
| `PATCH` | `/api/training-plans/{planId}/name` | Rename a plan |
| `PATCH` | `/api/training-plans/{planId}/archived` | Archive or restore a plan |
| `POST` | `/api/training-plans/{planId}/workouts/{workoutId}/logs` | Record a completed workout |
| `PUT` | `/api/workout-logs/{logId}` | Update a workout log |
| `POST` | `/api/assistant/ask` | Ask the training assistant a question |

Controller classes in each backend feature define the complete set of routes and request validation rules.

## Tests and builds

Run the backend test suite from the repository root:

```bash
./mvnw test
```

The suite includes athlete ownership checks, plan operations, workout logging, plan generation and validation, assistant context, and account/session security. The application context test starts PostgreSQL through Testcontainers and requires Docker. Focused service tests use mocked dependencies, including model providers.

Build the backend JAR:

```bash
./mvnw clean package
```

On Windows, use `.\mvnw.cmd` in place of `./mvnw`.

Run frontend checks and create a production bundle from `frontend/`:

```bash
npm run lint
npm run build
```

The frontend build runs TypeScript checks and writes the Vite bundle to `frontend/dist/`. For deployment, route the frontend and `/api` through the same origin; the development proxy is configured in [`frontend/vite.config.ts`](frontend/vite.config.ts).
