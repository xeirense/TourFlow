---
name: "TourFlow — B2B Travel Agency Design System"
description: "Calm, trustworthy B2B SaaS design system for TourFlow, an offer and sales platform for travel agencies in Azerbaijan."
---

## Overview

TourFlow is a calm, trustworthy B2B SaaS platform built for travel agency owners, managers, and their clients in Azerbaijan. The visual language prioritizes clarity, speed, and operational confidence over decorative flair. A deep navy-black (`#0B0F17`) anchors headers and primary actions against a cool light grey-blue canvas (`#EEF1F5`), while crisp white cards (`#FFFFFF`) with soft elevation and 12–16px rounded corners organize offers, hotel comparisons, and team pipelines cleanly.

## Colors

The palette pairs a deep navy-black primary (`#0B0F17`) for navigation headers and primary buttons with a calm, high-contrast cobalt blue accent (`#0051D5`) for active states, status indicators, and key calls to action. Surfaces sit on a cool light grey-blue background (`#EEF1F5`) with pure white elevated cards (`#FFFFFF`).

- **Primary (`#0B0F17`):** Deep navy-black used for primary action buttons, dark headers, and brand marks.
- **Accent (`#0051D5`):** Trustworthy cobalt blue for active navigation indicators, selected states, and primary accent CTAs.
- **Surface (`#EEF1F5`) & Card (`#FFFFFF`):** Cool grey-blue canvas with crisp white cards for clear visual separation.
- **Semantic Statuses:** Dedicated `success`, `warning`, `info`, and `error` tokens for offer statuses (göndərilib, baxılıb, otel seçilib, satılıb) and team statuses (aktiv, dəvət edilib). Never use status colors decoratively.

```yaml
colors:
  accent: "#0051D5"
  on-accent: "#FFFFFF"
  accent-container: "#DBE1FF"
  on-accent-container: "#00174B"
  success: "#0F766E"
  on-success: "#FFFFFF"
  success-container: "#CCFBF1"
  on-success-container: "#115E59"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#92400E"
  info: "#0369A1"
  on-info: "#FFFFFF"
  info-container: "#E0F2FE"
  on-info-container: "#075985"
  light:
    primary: "#0B0F17"
    on-primary: "#FFFFFF"
    primary-container: "#181C24"
    on-primary-container: "#DFE2EE"
    secondary: "#0051D5"
    on-secondary: "#FFFFFF"
    secondary-container: "#DBE1FF"
    on-secondary-container: "#00174B"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#EEF1F5"
    on-background: "#181C1F"
    surface: "#EEF1F5"
    surface-dim: "#D7DADE"
    surface-bright: "#F7FAFE"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F7FAFE"
    surface-container: "#EBEEF2"
    surface-container-high: "#E5E8EC"
    surface-container-highest: "#E0E3E7"
    on-surface: "#181C1F"
    surface-variant: "#E2E2E8"
    on-surface-variant: "#45474B"
    outline: "#76777C"
    outline-variant: "#C6C6CB"
    inverse-surface: "#0B0F17"
    inverse-on-surface: "#EEF1F5"
    inverse-primary: "#C3C6D2"
  dark:
    primary: "#C3C6D2"
    on-primary: "#181C24"
    primary-container: "#0B0F17"
    on-primary-container: "#DFE2EE"
    secondary: "#B4C5FF"
    on-secondary: "#002A78"
    secondary-container: "#0053DB"
    on-secondary-container: "#EEF0FF"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#101417"
    on-background: "#E0E3E7"
    surface: "#101417"
    surface-dim: "#101417"
    surface-bright: "#363A3D"
    surface-container-lowest: "#0B0F12"
    surface-container-low: "#181C1F"
    surface-container: "#1C2023"
    surface-container-high: "#262A2E"
    surface-container-highest: "#313538"
    on-surface: "#E0E3E7"
    surface-variant: "#45474B"
    on-surface-variant: "#C6C6CB"
    outline: "#909096"
    outline-variant: "#45474B"
    inverse-surface: "#E0E3E7"
    inverse-on-surface: "#181C1F"
    inverse-primary: "#5B5E68"
```

## Typography

**Inter** is used across both headline and body roles for maximum legibility with Azerbaijani diacritics (`ə`, `ğ`, `ı`, `ö`, `ş`, `ü`, `ç`) and crisp tabular numbers (`tabular-nums`) for prices, dates, and conversion metrics. **JetBrains Mono** is reserved for offer codes, timestamps, and PIN digits.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 48px
    fontWeight: 700
    lineHeight: 56px
    letterSpacing: -0.75px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 40px
    letterSpacing: -0.5px
  headline-md:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-sm:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.15px
  title-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.25px
  label-sm:
    fontFamily: "Inter"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.4px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

Desktop applications (Owner Dashboard, Manager "Bu gün", Create Offer Form, Team Page) use a persistent 240px left sidebar with a fluid main workspace (`max-w-[1200px]` inner container) and `24px–32px` page padding. The Marketing Landing Page uses a centered `1200px` max-width container with generous `64px–80px` vertical section rhythm. The Customer Offer Page is mobile-first (`390px`), single-column with `16px` horizontal padding and comfortable touch targets (`44px+`). All spacing follows a strict `4px`/`8px` grid.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 64px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy is established primarily through surface contrast (`#FFFFFF` cards sitting on `#EEF1F5` canvas) paired with subtle `1px` borders (`outline-variant` at low opacity) and soft, diffused ambient shadows (`0 2px 8px rgba(11, 15, 23, 0.04)`). Avoid heavy drop shadows, neon glows, or glassmorphism.

## Shapes

Cards and primary containers use `12px` (`md`) to `16px` (`lg`) rounded corners. Buttons, inputs, and table action controls use `8px` (`DEFAULT`) or `12px` (`md`). Status badges and filter chips use `full` (`9999px`) or `8px`. When nesting elements inside a padded card, step the inner radius down accordingly.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp and understated, honoring `prefers-reduced-motion`. Interactive controls respond within `120ms` on hover and state changes. Nothing loops or animates purely for decoration.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Language:** All UI text is in plain, literate Azerbaijani (`Azərbaycan dili`). No English filler, no hype, and no promotional clichés like "ən isti təkliflər".
- **Tone:** Calm, direct, professional B2B. Speak clearly to travel agency owners, managers, and travelers.
- **Capitalisation:** Sentence case for headings, navigation items, buttons, and table headers.
- **Action Labels:** Clear verb phrases (`Təklif yarat`, `Şablon kimi yadda saxla`, `Bu oteli seçirəm`, `Dəvət et`).
- **Numbers & Dates:** Use `tabular-nums` for all prices (`1 450 AZN`, `$1 280`, `€980`), dates (`14–21 İyun`), and counts.

## In the code

- Tokens live in `tailwind.config.ts`: `ink`, `canvas`, `brand` (cobalt, 600 = `#0051D5`), `success`, `warning`, `info`, `rounded-card`, `shadow-card`, `shadow-lift`.
- Shared classes in `app/globals.css`: `.card`, `.card-lg`, `.btn-*`, `.input`, `.chip`, `.tnum`, and the status badges
  `.status-sent` (göndərilib), `.status-viewed` (baxılıb), `.status-selected` (otel seçilib), `.status-sold` (satılıb / aktiv), `.status-waiting` (diqqət / dəvət edilib).
- Signed-in pages use the dark 240px sidebar from `app/components/AppHeader.tsx`.
