# Future Feature: Universal Nutrition Tracking & AI Prompt-to-JSON Onboarding

**Status:** Planned (Future)

## Overview

A universal food, intake, calorie, and macro/micronutrient tracking feature that adapts completely to each user without requiring the app itself to run a heavy onboarding wizard or call an LLM directly.

## Core Flow

1. **Copy Prompt from App**
   - The app provides a copyable onboarding prompt designed to be pasted into any external AI agent (ChatGPT, Claude, Gemini, etc.).
2. **Interactive AI Interview**
   - The prompt instructs the AI to ask the user targeted questions one-by-one (or in short batches) about:
     - Body stats & activity level (if the user wants to share them)
     - Primary goal (fat loss, maintenance, muscle gain, recomp, athletic performance, health/habit tracking, etc.)
     - Diet style & restrictions (omnivore, vegetarian, vegan, keto, halal, kosher, allergies, intolerances, cultural cuisines)
     - Macro / calorie / nutrient priorities (calories, protein, carbs, fat, fiber, water, sodium, caffeine, custom targets)
     - Meal structure & preferences (number of meals, fasting window, typical foods, budget, cooking effort)
     - Tracking strictness (exact grams, rough portions, simple habit checks)
3. **JSON Config Generation**
   - Once the questions are finished, the AI outputs a single structured JSON payload (versioned schema) summarizing the user's personalized profile, daily targets, meal slots, food tracking rules, and UI preferences.
4. **Paste & Import into App**
   - The user copies the JSON back into the app.
   - The app validates it (with clear error feedback if malformed) and adapts its nutrition dashboard, targets, meal logging slots, and tracking metrics to match the user.

## Future Design Considerations

- **Schema versioning:** Include a `schemaVersion` field so older exported configs remain compatible as the tracker evolves.
- **Partial / flexible fields:** Users should be able to track only what they care about (e.g., just calories + protein, or full micros + water).
- **Re-calibration:** Support copying an "update prompt" that includes the current JSON so the user can adjust goals later with their AI agent.
- **Validation & safety:** Parse strictly as JSON (strip markdown code fences if pasted), validate ranges, and let the user preview/edit before saving.
- **Universal food logging:** Support custom foods, quick calorie/macro entries, saved meals, and region-agnostic units (g, oz, ml, cups, servings).
