# Module 03: React

React is the library that builds every screen in Quran Arena. Its central idea is simple and worth memorising word for word:

> **UI is a function of state.** You describe what the screen should look like for the current data. When the data changes, React works out what changed on screen and updates it.

You never write "find the score element and change its text to 12" (the jQuery/vanilla way). You write "the score element shows `score`", and then you change `score`. Everything in this module follows from that.

```mermaid
flowchart LR
    S["State<br/>(useState, props, context)"] -->|"your component function runs"| J["JSX:<br/>a description of the UI"]
    J -->|"React compares with last time"| D["DOM updates<br/>(only what changed)"]
    E["Event<br/>(click, typing, fetch finished, timer)"] -->|"setState(...)"| S
```

This module covers React itself. Module 04 then covers what Next.js adds on top (pages, server components, routing). Some examples here are inside Next.js pages, and you'll see things like `Link` and `useRouter` from `next/...`; treat them as black boxes until Module 04.

**Version note:** the repo uses React 19 ([`package.json`](../../package.json)). Most tutorials online are still written for React 18, which is nearly identical for everything in this module.

## Lessons

1. [Components, JSX and props](01-components-jsx-props.md)
2. [State and events](02-state-and-events.md)
3. [Effects and refs](03-effects-and-refs.md)
4. [Context and custom hooks](04-context-and-custom-hooks.md)
5. [Rendering, performance and styling](05-rendering-performance-styling.md)
6. [Checkpoint](checkpoint.md) ([answers](checkpoint-answers.md))

## Studying React in this repo

- Start the dev server (`npm run dev`) and keep the app open next to the code. Change some text in a component, save, and watch it update instantly. This *hot reload* makes React much easier to learn by experiment.
- Install the **React Developer Tools** browser extension. It adds a "Components" tab to the browser's dev tools where you can click any element on the page and see the component that rendered it, its props, and its state. Use it constantly in this module.
- Pure-React experiments are easiest inside the app itself: make a throw-away page at `src/app/scratch/page.tsx` (visit `/scratch`) and delete it afterwards. Don't commit it.
