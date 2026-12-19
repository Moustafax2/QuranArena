# Module 01: Modern JavaScript

TypeScript is JavaScript with types added on top, so every line of Quran Arena is JavaScript underneath. Most beginner courses stop at `var`, `for` loops and `function`. This repo uses the modern features almost everywhere: arrow functions, destructuring, spread, `?.` and `??`, array methods, `async`/`await` and modules. If those aren't solid, React and Next.js will feel like magic.

This module only uses plain JavaScript in its own examples. When it links to repo code you'll see type annotations like `: string` or `<T>`. **Ignore them for now**: mentally delete everything after a colon in a parameter list, and anything in angle brackets. Module 02 covers them.

## Lessons

1. [Values, variables and functions](01-values-and-functions.md)
2. [Objects and arrays](02-objects-and-arrays.md)
3. [Asynchronous JavaScript](03-async.md)
4. [Modules, errors and classes](04-modules-errors-classes.md)
5. [Deeper JavaScript: the parts that cause real bugs](05-deeper-javascript.md) (advanced: regex, `this` and prototypes, iteration and generators, microtasks, dates, numbers)
6. [Checkpoint](checkpoint.md) ([answers](checkpoint-answers.md))

Lessons 1 to 4 are what you need before Module 02. Lesson 5 is the advanced layer; you can do it now or come back after Module 04 or 05, when you'll recognize more of the code it uses.

## Running the examples

Make a scratch folder that git ignores:

```bash
mkdir -p misc/course-playground
```

Put experiments in files like `misc/course-playground/try.mjs` and run them with:

```bash
node misc/course-playground/try.mjs
```

(`.mjs` tells Node the file uses `import`/`export` syntax. You'll see why in lesson 4.)

For quick one-liners, just type `node` to open an interactive prompt and paste code into it. Press `Ctrl+C` twice to exit.
