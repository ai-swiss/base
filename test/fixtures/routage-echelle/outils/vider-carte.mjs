#!/usr/bin/env node
// Lecteur en commande qui ne décide rien: il écrit la carte reçue par le port `routing.reader` dans <fichier>.
// Sert à obtenir la carte exacte que BASE donne à un lecteur. Usage (par route-eval): node vider-carte.mjs <fichier>
import fs from "node:fs";
const lecture = JSON.parse(fs.readFileSync(0, "utf8"));
fs.writeFileSync(process.argv[2], JSON.stringify(lecture.carte));
process.stdout.write(JSON.stringify({ issue: "abstention", motif: "vidage_de_carte" }));
