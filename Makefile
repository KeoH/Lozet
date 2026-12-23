.DEFAULT_GOAL := help

PNPM ?= pnpm
CARGO ?= cargo
PYTHON ?= python3

.PHONY: help install icons install-desktop dev web build build-tauri bundle check test test-web test-rust fmt clean

help: ## Show available commands
	@awk 'BEGIN {FS = ":.*##"; printf "\n\033[1mLozet — KeoH Game Suite\033[0m\n\n"} /^[a-zA-Z0-9_-]+:.*?##/ { printf "  \033[33m%-16s\033[0m %s\n", $$1, $$2 } END { printf "\n" }' $(MAKEFILE_LIST)

install: ## Install JS/TS dependencies with pnpm
	$(PNPM) install

icons: ## Generate PNG and ICO app icons from scripts/generate-icons.py
	$(PYTHON) scripts/generate-icons.py

install-desktop: ## Install Linux .desktop entry and hicolor icons for Wayland/GNOME
	./scripts/install-desktop.sh

dev: ## Launch Lozet desktop app (Tauri + Angular on :1460)
	$(PNPM) run tauri:dev

web: ## Run only the Angular frontend in browser on http://localhost:1460 (demo mode)
	$(PNPM) start

build: ## Build the Angular frontend for production
	$(PNPM) run build

build-tauri: ## Build the native Tauri desktop binary
	$(PNPM) run tauri:build

bundle: ## Build Linux packages (.deb, .rpm, .AppImage)
	$(PNPM) run tauri:build -- --bundles deb,rpm,appimage

check: ## Check the Rust workspace (cargo check --workspace)
	$(CARGO) check --workspace

test: test-web test-rust ## Run Angular (Vitest) and Rust workspace tests

test-web: ## Run frontend unit tests (Vitest)
	$(PNPM) run test:ci

test-rust: ## Run Rust unit tests across the workspace
	$(CARGO) test --workspace

fmt: ## Format Rust and TypeScript/HTML/SCSS files
	$(CARGO) fmt --all
	$(PNPM) exec prettier --write "src/**/*.{ts,html,scss}"

clean: ## Clean build artifacts
	rm -rf dist .angular coverage
	$(CARGO) clean
