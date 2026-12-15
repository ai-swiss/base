#!/usr/bin/env node
// calcul-serie: le montant d'une série de séances, soit le nombre de séances multiplié par le tarif d'une séance. Le
// tarif est une entrée, et la table de tarifs.md reste le seul endroit qui le fixe. Le calcul se fait en centimes
// entiers: aucune fraction binaire ne change un centime affiché.
const refuser = (raison) => {
  process.stderr.write(`calcul-serie: ${raison}\n`);
  process.exit(2);
};
const valeurs = process.argv.slice(2);
if (valeurs.length !== 2) refuser(`attend 2 valeurs (seances, tarif_chf), en a reçu ${valeurs.length}`);
const [seances, tarif] = valeurs;
if (!/^[0-9]+$/.test(seances)) refuser(`seances: ${seances} n'est pas un nombre entier de 0 ou plus`);
if (!/^[0-9]+(\.[0-9]{1,2})?$/.test(tarif)) refuser(`tarif_chf: ${tarif} n'est pas un montant de 0 ou plus avec deux décimales au plus`);
const [francs, decimales = ''] = tarif.split('.');
const centimes = BigInt(seances) * (BigInt(francs) * 100n + BigInt(decimales.padEnd(2, '0')));
process.stdout.write(`montant=${centimes / 100n}.${String(centimes % 100n).padStart(2, '0')} CHF\n`);
