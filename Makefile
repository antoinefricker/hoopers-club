# Go-to entry point for everyday tasks. Run `make` to list the targets.
# Targets stay thin: they call pnpm scripts, turbo or docker compose.
# Every target has a `## description` comment, which `make help` prints.

.DEFAULT_GOAL := help

DB = pnpm --filter @hoopers-club/db
SEED = pnpm --filter @hoopers-club/seed

# Extra arguments for a script, for example: make db-generate ARGS="--custom --name=seed"
ARGS ?=

.PHONY: help install setup dev dev-stop services-up services-down build start lint format typecheck test test-e2e plays-figures check \
	db-generate db-migrate db-seed db-export-seed db-reset db-studio clean

help: ## List all targets
	@grep -E '^[a-zA-Z0-9_-]+:.*## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*## "}; {printf "  %-16s %s\n", $$1, $$2}'

install: ## Install the dependencies only
	pnpm install

setup: ## First-time setup: dependencies, .env, services, migrations and seed
	$(MAKE) install
	@test -f .env || { cp .env.example .env && echo "Created .env from .env.example"; }
	$(MAKE) services-up
	$(MAKE) db-migrate
	$(MAKE) db-seed

dev: services-up ## Start the services if needed, then run the app and the worker in watch mode
	pnpm dev

# The patterns are anchored on this checkout so that other projects' watchers are left alone.
# The bracket in [r]eact-router and [t]sx keeps pkill from matching this recipe's own shell.
dev-stop: ## Stop the app and the worker started by `make dev` (the services keep running)
	-@pkill -f "$(CURDIR)/node_modules/.*[t]urbo.* run dev"
	-@pkill -f "$(CURDIR)/apps/pwa/.*[r]eact-router/dev/bin.cjs dev"
	-@pkill -f "$(CURDIR)/apps/worker/.*[t]sx/dist/cli.mjs watch"
	@echo "Dev processes stopped"

services-up: ## Start local Postgres, Mailpit and object storage and wait until they are ready
	docker compose up -d --wait

services-down: ## Stop local Postgres, Mailpit and object storage (data is kept)
	docker compose down

build: ## Build all apps and packages
	pnpm build

start: ## Build, then run the production build of the app and the worker locally
	pnpm start

lint: ## Run ESLint on every package
	pnpm lint

format: ## Format all files with Prettier
	pnpm format

typecheck: ## Run the TypeScript check on every package
	pnpm typecheck

test: ## Run unit and component tests (Vitest)
	pnpm test

test-e2e: services-up ## Run end-to-end tests (Playwright, uses the installed Chrome)
	pnpm test:e2e

plays-figures: ## Recapture the plays glossary figures from the running app (run `make dev` first)
	pnpm --filter @hoopers-club/pwa figures

check: lint typecheck test ## Run lint, typecheck and tests: run before committing

db-generate: ## Generate a migration from schema changes (pass ARGS="--custom --name=..." if needed)
	$(DB) db:generate $(ARGS)
	@echo "Remember to update documentation/database-diagram.mermaid"

db-migrate: services-up ## Apply migrations to the local database
	$(DB) db:migrate

db-seed: services-up ## Create the first accounts, then the demo content, in the local database
	$(DB) db:seed
	$(SEED) db:import

db-export-seed: services-up ## Export the local database to the demo files in packages/seed/data
	$(SEED) db:export

db-reset: ## Delete the local database and its data, then migrate and seed again
	docker compose down -v
	$(MAKE) db-migrate
	$(MAKE) db-seed

db-studio: services-up ## Open Drizzle Studio on the local database
	$(DB) db:studio

storybook: ## Run Storybook (the block views and editors) on http://localhost:6006
	pnpm --filter @hoopers-club/pwa storybook

clean: ## Remove build output, test reports and caches (keeps dependencies and .env)
	rm -rf .turbo apps/*/.turbo packages/*/.turbo
	rm -rf apps/pwa/build apps/pwa/.react-router apps/pwa/storybook-static
	rm -rf apps/pwa/test-results apps/pwa/playwright-report apps/pwa/blob-report
