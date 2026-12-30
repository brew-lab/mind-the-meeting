/** Runs every check side by side, and shows the output of those that fail. */
export {};

const parts = ['lint', 'typecheck', 'test', 'test:hook', 'test:ha', 'test:site', 'test:browser'];

async function run(name: string): Promise<boolean> {
  const start = performance.now();
  const child = Bun.spawn(['bun', 'run', name], { stdout: 'pipe', stderr: 'pipe' });
  const [output, errors, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  const seconds = Math.round((performance.now() - start) / 1000);
  if (code !== 0) console.log(`\n${output}${errors}`);
  console.log(`${code === 0 ? 'ok    ' : 'FAILED'} ${name} (${seconds} s)`);
  return code === 0;
}

// The browser tests need it, and it must not change under them.
const passed = (await run('build')) && (await Promise.all(parts.map(run))).every(Boolean);
process.exit(passed ? 0 : 1);
