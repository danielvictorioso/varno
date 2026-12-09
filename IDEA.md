# Idea

A modern, professional e-commerce storefront with motion design and a tasteful 3D touch.

## 1. Problem

Most independent online stores run on templates that look and feel the same.
Shoppers cannot inspect a product well from flat photos, so they hesitate and return more.
Store owners who want a premium, brand-led experience either pay an agency for a custom build or accept a generic theme.

## 2. Target User

- Shoppers: design-aware buyers of considered goods (home objects, audio, accessories) who compare carefully before buying.
- Store owner: a small premium brand that wants its store to feel as crafted as its products and needs simple catalog, stock and order management.

## 3. Core Loop

Browse a curated catalog -> inspect a product (360-degree 3D view, materials, variants) -> add to cart with satisfying feedback -> check out quickly -> receive order confirmation and tracking -> return for new drops.

## 4. Must-Have Tech/Constraints

- Design: very modern but professional; restrained palette, strong typography, no gimmicks that slow buying.
- Motion: page and route transitions, add-to-cart and cart-drawer choreography, hover and press micro-interactions, scroll reveals; all respect `prefers-reduced-motion`.
- 3D: an interactive 3D product viewer on the product page and one 3D hero moment on the home page; lazy-loaded with a static fallback.
- Backend: C# on ASP.NET Core (current LTS) Minimal APIs, EF Core with Npgsql and EF Core migrations, xUnit with Testcontainers, ProblemDetails errors.
- Frontend: React with TypeScript on Vite, TanStack Query, React Router, Motion, React Three Fiber with drei.
- Data: PostgreSQL.
- Isolation: everything runs in Docker (compose with db, api, web); .NET builds and tests run in the .NET SDK container, since .NET is not installed on the host.
- Payments: a provider's test mode only (no real charges) for this sample.
- Platform: responsive web, 1280px desktop and 360px mobile.
