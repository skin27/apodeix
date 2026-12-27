/** Starts the built app for this computer only: it can spend money and shows private texts. */
process.env.HOST ??= '127.0.0.1';
process.env.PORT ??= '3000';
process.env.ORIGIN ??= `http://localhost:${process.env.PORT}`;
const server = new URL('../build/index.js', import.meta.url).href;
await import(server);
console.log(`apodeix: http://localhost:${process.env.PORT}`);
