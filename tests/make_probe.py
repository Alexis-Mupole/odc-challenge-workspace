import io

src = open('bot.js', encoding='utf-8').read()
src = src.replace("const BOT_VERSION = 'v009';", "const BOT_VERSION = 'v009probe';", 1)
needle = "  if (state === null) return false;\n\n  const control = computeControl(state.myU, state.oppU);"
repl = """  if (state === null) return false;

  if (turn === 0) { for (let i = 0; i < planetCount; i++) console.error('[ADJ] ' + i + ' ' + adj[i].join(',')); }
  console.error('[STATE] t=' + turn + ' n=' + planetCount);
  for (let i = 0; i < planetCount; i++) console.error('[P] ' + i + ' ' + state.myU[i] + ' ' + state.myTol[i] + ' ' + state.oppU[i] + ' ' + state.oppTol[i] + ' ' + state.canAssign[i]);

  const control = computeControl(state.myU, state.oppU);"""
assert needle in src
src = src.replace(needle, repl, 1)
open('tests/bot_probe.js', 'w', encoding='utf-8').write(src)
print('wrote tests/bot_probe.js', len(src))
