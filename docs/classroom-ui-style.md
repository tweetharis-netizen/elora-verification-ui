# Elora Classroom UI Style Guide

This document defines the minimal, calm, "Tines meets Google Classroom" visual language for Elora's inside classroom views across all roles (Teacher, Student, Parent).

## Core Philosophy
- **Clarity over Density**: Avoid trying to pack too much data into a single view.
- **Calm UI**: Interfaces should feel reassuring and focused, avoiding visual noise.
- **Minimalist Aesthetic**: Rely on spacing, typography, and very subtle borders/shadows rather than heavy, colorful containers.

## 1. Color & Contrast
- **Whitespace**: Use generous whitespace (`#FFFFFF` for primary cards, `#FDFBF5` or `#F8FAFC` for page backgrounds) to let content breathe.
- **Role Accents**: 
  - **Teacher (Teal)**: `#0D9488` (teal-600) for primary actions, `#134E4A` (teal-900) for sidebar/headers. Use `#CCFBF1` (teal-50) for very light accents.
  - **Student (Purple)**: `#7C3AED` (violet-600) for primary actions, `#4C1D95` (violet-900) for sidebar/headers. Use `#F5F3FF` (violet-50) for very light accents.
  - **Parent (Orange)**: `#EA580C` (orange-600) for primary actions, `#7C2D12` (orange-900) for sidebar/headers. Use `#FFF7ED` (orange-50) for very light accents.
- **Warnings/Alerts**: Avoid overly saturated, heavy red blocks (like `#9F1239` with rose backgrounds). Use subtle borders (e.g., `border-l-orange-500` or `border-l-red-400`) on white cards, with corresponding colored text for the alert label.

## 2. Typography & Hierarchy
- **Typeface**: System Sans (e.g., Inter, `-apple-system, sans-serif`).
- **Headers**: 
  - Page Titles: `text-2xl font-bold tracking-tight text-slate-900`.
  - Section Headers: `text-lg font-semibold tracking-tight text-slate-900`.
- **Labels/Metadata**: Use `text-[11px] font-medium uppercase tracking-widest text-slate-500` for overline labels.
- **Body**: `text-sm text-slate-700`.

## 3. Borders & Shadows
- **Containers**: Use a `rounded-xl` or `rounded-2xl` radius.
- **Borders**: Replace heavy shadows and dark borders with a subtle 1px border: `border border-[#EAEAEA]` or `border border-slate-200`.
- **Shadows**: Use an extremely soft, diffuse shadow instead of harsh drop shadows. 
  - *Utility class*: `shadow-[0_8px_30px_rgb(0,0,0,0.04)]` or Tailwind's `shadow-sm`. Remove generic `shadow-md` or `shadow-lg` on static cards.

## 4. Layout Grids & Spacing
- **Rhythm**: Use consistent gaps. 
  - `gap-4` (16px) or `gap-6` (24px) for card grids.
  - `space-y-6` (24px) for vertical stacking of distinct sections.
- **Padding**: Cards should have generous padding, e.g., `p-5` or `p-6` for main content, `p-4` for compact lists.

## 5. Copilot Integration
- **Placement**: Copilot (`EloraAssistantCard` or similar entry points) should not overwhelm the main workflow.
- **Style**: Use a very subtle, perhaps slightly distinct background (e.g., a faint gradient or very light tinted background matching the role color) and a simple Sparkles icon to invite interaction without demanding attention.
