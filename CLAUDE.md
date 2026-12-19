# Turbulence

## Git & Google AI Studio Rules
- `main` is the primary local branch; `ai-studio` is synced with Google AI Studio.
- Never overwrite local `package.json`, `vite.config.*`, or `tsconfig.json` with Google AI Studio's sandbox `importmap` or CDN overrides when merging from `ai-studio`.
- Before starting work, always run `git status` and `git pull` to ensure the working tree is clean.
