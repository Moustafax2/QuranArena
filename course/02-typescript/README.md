# Module 02: TypeScript

TypeScript is JavaScript plus a **type checker**. You write type annotations (`id: number`), and before the code runs, the checker reads the whole project and reports places where values are used in ways that can't work: calling a method that doesn't exist, passing a string where a number is expected, forgetting that something might be `null`.

Then the types are **erased**. The browser and Node only ever run plain JavaScript. Types have no effect at runtime: they can't validate data coming from the network, and a wrong type annotation won't make the program behave differently. Keep that in mind throughout this module, because it explains why the repo still needs runtime checks like [`src/lib/api-validation.ts`](../../src/lib/api-validation.ts).

```mermaid
flowchart LR
    TS["page.tsx<br/>(TypeScript + JSX)"] --> Check{"Type checker<br/>tsc / your editor"}
    Check -->|"errors"| You["Red squiggles,<br/>build fails"]
    Check -->|"ok"| Strip["Types erased,<br/>JSX compiled"]
    Strip --> JS["Plain JavaScript"] --> Run["Runs in browser<br/>or on the server"]
```

**For reading this repo, types are a gift.** Hover any variable in VS Code and it tells you exactly what shape the data has. Most of the "what is this object?" questions from Module 01 are answered by a hover.

## Lessons

1. [Basic types, interfaces and type aliases](01-basic-types.md)
2. [Unions, narrowing and type guards](02-unions-and-narrowing.md)
3. [Generics and utility types](03-generics-and-utility-types.md)
4. [The TypeScript toolchain](04-toolchain.md)
5. [Advanced types: computing types from other types](05-advanced-types.md) (advanced: `keyof`, indexed access, mapped and conditional types, `infer`, `satisfies`, branded types, how a typed database client works)
6. [Checkpoint](checkpoint.md) ([answers](checkpoint-answers.md))

Lesson 5 is the advanced layer. It reads best after Module 05, when the `Database` types it uses are familiar.

## Running the examples

Put experiments in `misc/course-playground/*.ts`. Two commands:

```bash
npx tsx misc/course-playground/try.ts     # RUN it (types are stripped, not checked)
npx tsc --noEmit --strict misc/course-playground/try.ts   # CHECK it (reports type errors, runs nothing)
```

`tsx` is already in the project's devDependencies. Notice that `tsx` will happily run code with type errors: only `tsc` (or your editor) checks types. The simplest workflow is to watch the red squiggles in VS Code while you type, and use `tsx` to run.
