// MÁ IDEIA — Sarcastic Narrator & Post-Match Funny Stats

const LINES = {
  fall: [
    'A gravidade continua invicta.',
    'O chão estava logo ali.',
    'Definitivamente uma decisão.',
    'Esqueceu que precisa de chão para andar.',
    'Um passo corajoso em direção ao nada.',
  ],
  fastDeath: [
    'Participação especial.',
    'Obrigado por comparecer.',
    'Entrou, fez merda, saiu.',
    'Recorde mundial de incompetência.',
    'Nem esquentou o teclado.',
  ],
  dangerVote: [
    'A democracia foi um erro.',
    'Vocês escolheram isso.',
    'Nenhuma responsabilidade será assumida.',
    'O problema nunca foi o sistema. Foram vocês.',
    'A maioria decidiu sofrer junta.',
  ],
  indirectKill: [
    'Amizade encerrada com sucesso.',
    'Atitude perfeitamente questionável.',
    'Isso vai render uma discussão.',
    'Trabalho em equipe: um empurra, o outro morre.',
    'Confiança destruída em 60 quadros por segundo.',
  ],
  win: [
    'O menos incompetente.',
    'Sobreviveu por motivos ainda desconhecidos.',
    'Parabéns por não morrer.',
    'Infelizmente, temos um vencedor.',
    'Venceu puramente por exclusão.',
  ],
  tie: [
    'Todo mundo morreu junto. Eficiência máxima.',
    'Empate técnico em incompetência.',
    'Ninguém merecia ganhar mesmo.',
  ],
  suddenDeath: [
    'Chega de enrolação.',
    'A paciência acabou.',
    'Vamos resolver essa merda.',
    'Hora de reduzir esse condomínio.',
  ],
  revenge: [
    'Morreu, mas continua sendo um problema.',
    'Nem depois de morto você sossega.',
    'A contribuição do falecido foi questionável.',
    'Vingança póstuma: o rancor vence a morte.',
  ],
  hazardKill: [
    'O aviso estava piscando em neon.',
    'Testou se o perigo era de verdade. Era.',
    'Curiosidade premiada com eliminação.',
    'Tinha o mapa inteiro e escolheu ficar ali.',
    'Abraçou a armadilha com carinho.',
  ],
  voteCalled: [
    'Pausa dramática para piorar tudo!',
    'Alguém apertou o botão do pânico democrático!',
    'Lá vem decisão irresponsável...',
    'Congela tudo! Hora de estragar a rodada!',
    'Atenção: democracia emergencial acionada!',
  ],
};

export function pickNarratorLine(category, rng = Math.random, context = {}) {
  const pool = LINES[category] || LINES.hazardKill;
  const idx = Math.floor(rng() * pool.length) % pool.length;
  let line = pool[idx];
  if (context.prefix) {
    line = `${context.prefix}: ${line}`;
  }
  return line;
}

/**
 * Generates post-match funny statistics from real recorded match stats.
 * @param {Array<{id:string, name:string, color:string, wins:number, stats:object}>} players
 */
export function computeFunnyAwards(players) {
  if (!players || players.length === 0) return [];
  const awards = [];

  const bestBy = (fn, minVal = 1) => {
    let best = null;
    let bestVal = -Infinity;
    for (const p of players) {
      const v = fn(p);
      if (v > bestVal) {
        bestVal = v;
        best = p;
      }
    }
    if (!best || bestVal < minVal) return null;
    return { player: best, value: bestVal };
  };

  // Maior sabotador (indirect kills + pushes + throws)
  const sabotador = bestBy((p) => (p.stats.indirectKills || 0) * 5 + (p.stats.pushesLanded || 0) + (p.stats.grabsLanded || 0) * 2, 1);
  if (sabotador) {
    awards.push({
      title: 'Maior Sabotador',
      playerName: sabotador.player.name,
      color: sabotador.player.color,
      detail: `${sabotador.player.stats.indirectKills || 0} traições, ${sabotador.player.stats.pushesLanded || 0} empurrões`,
    });
  }

  // Maior desastre ambulante (deaths + self-hazard)
  const desastre = bestBy((p) => (p.stats.deaths || 0) * 3 + (p.stats.fastDeaths || 0) * 4, 1);
  if (desastre) {
    awards.push({
      title: 'Maior Desastre Ambulante',
      playerName: desastre.player.name,
      color: desastre.player.color,
      detail: `${desastre.player.stats.deaths || 0} eliminações (${desastre.player.stats.fastDeaths || 0} relâmpago)`,
    });
  }

  // Mais arremessado
  const arremessado = bestBy((p) => (p.stats.timesPushed || 0) + (p.stats.timesGrabbed || 0) * 2, 1);
  if (arremessado) {
    awards.push({
      title: 'Mais Arremessado',
      playerName: arremessado.player.name,
      color: arremessado.player.color,
      detail: `virou projétil ${arremessado.value} vezes`,
    });
  }

  // Mais tempo no ar
  const noAr = bestBy((p) => Math.round((p.stats.airTicks || 0) / 60), 1);
  if (noAr) {
    awards.push({
      title: 'Mais Tempo no Ar',
      playerName: noAr.player.name,
      color: noAr.player.color,
      detail: `${noAr.value}s sem encostar no chão`,
    });
  }

  // Pior eleitor (voted for lethal/environmental disasters most)
  const eleitor = bestBy((p) => (p.stats.chaosVotes || 0), 1);
  if (eleitor) {
    awards.push({
      title: 'Pior Eleitor',
      playerName: eleitor.player.name,
      color: eleitor.player.color,
      detail: `${eleitor.value} votos em catástrofes duvidosas`,
    });
  }

  // Primeiro a fazer merda
  const primeiro = bestBy((p) => (p.stats.firstDeaths || 0), 1);
  if (primeiro) {
    awards.push({
      title: 'Primeiro a Fazer Merda',
      playerName: primeiro.player.name,
      color: primeiro.player.color,
      detail: `abriu a contagem de mortos ${primeiro.value}x`,
    });
  }

  // Sobrevivente por acidente (wins with few pushes/kills)
  const acidente = bestBy((p) => {
    const survived = p.stats.roundsSurvived || 0;
    const aggro = (p.stats.indirectKills || 0) + (p.stats.pushesLanded || 0);
    return survived > 0 ? survived * 10 - aggro : -999;
  }, 1);
  if (acidente) {
    awards.push({
      title: 'Sobrevivente por Acidente',
      playerName: acidente.player.name,
      color: acidente.player.color,
      detail: `sobreviveu ${acidente.player.stats.roundsSurvived || 0} rodada(s) quase sem encostar em ninguém`,
    });
  }

  return awards;
}
