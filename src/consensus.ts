import type { Answer, Consensus, Signal, StockCall } from './types';

const SIGNALS: readonly Signal[] = ['beli', 'tahan', 'jual'];

/** Suara 3 model per emiten dihitung dengan kode (bukan AI): mayoritas >= 2 menang, selain itu "tidak sepakat". */
export function buildConsensus(symbol: string, calls: StockCall[]): Consensus {
  const votes: Record<Signal, number> = { beli: 0, tahan: 0, jual: 0 };
  for (const c of calls) votes[c.sinyal]++;
  const top = SIGNALS.reduce((a, b) => (votes[b] > votes[a] ? b : a));
  const tied = SIGNALS.filter((s) => votes[s] === votes[top]).length > 1;
  const hasil = calls.length === 0 ? 'tidak sepakat' : calls.length === 1 || !tied ? top : 'tidak sepakat';
  const matching = calls.filter((c) => c.sinyal === top);
  const keyakinan = hasil === 'tidak sepakat' || matching.length === 0
    ? null
    : Math.round(matching.reduce((a, c) => a + c.keyakinan, 0) / matching.length);
  return { symbol, votes, hasil, keyakinan, jumlahModel: calls.length };
}

export function consensusFromAnswers(symbols: string[], answers: Answer<StockCall[]>[]): Consensus[] {
  return symbols.map((symbol) =>
    buildConsensus(
      symbol,
      answers.flatMap((a) => a.value.filter((c) => c.symbol === symbol)),
    ),
  );
}
