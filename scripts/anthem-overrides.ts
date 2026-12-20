/**
 * Commons files for countries whose Wikidata anthem item has no audio (P51).
 * Also public-domain alternatives tried before Wikidata's file when that one is not PD/CC0.
 * Found by searching Commons; the build script still checks each file's license.
 */
export const ANTHEM_OVERRIDES: Record<string, { file: string; title: string }> = {
  af: { file: 'National anthem of Afghanistan, performed by the United States Navy Band.wav', title: 'National anthem of Afghanistan' },
  bf: { file: 'National anthem of Burkina Faso.oga', title: 'Ditanyè' },
  ci: { file: 'United States Navy Band - National Anthem of Côte D\'Ivoire "L\'Abidjanaise".ogg', title: "L'Abidjanaise" },
  cl: { file: 'United States Navy Band - National Anthem of Chile.ogg', title: 'National Anthem of Chile' },
  cm: { file: 'Cameroonian national anthem, performed by the United States Navy Band.ogg', title: 'Chant de Ralliement' },
  cn: { file: 'March of the Volunteers instrumental.ogg', title: 'March of the Volunteers' },
  cz: { file: 'Kde domov můj.ogg', title: 'Kde domov můj' },
  es: { file: 'Marcha Real-Royal March by US Navy Band.ogg', title: 'Marcha Real' },
  gb: { file: 'U.S. Navy Band - God Save the King.oga', title: 'God Save the King' },
  gm: { file: 'For The Gambia Our Homeland (instrumental).ogg', title: 'For The Gambia Our Homeland' },
  iq: { file: 'United States Navy Band - Mawtini.ogg', title: 'Mawtini' },
  dj: { file: 'The Djiboutian anthem.ogg', title: 'Djibouti' },
  ki: { file: 'Kiribati Anthem Performed by US Navy Band.oga', title: 'Teirake Kaini Kiribati' },
  md: { file: 'Imnul Republicii Moldova US NAVY.ogg', title: 'Limba noastră' },
  mk: { file: "North Macedonia's National Anthem.ogg", title: 'Denes nad Makedonija' },
  mn: { file: 'Mongolian national anthem, performed by the United States Navy Band.ogg', title: 'National anthem of Mongolia' },
  pg: { file: 'O Arise, All You Sons (instrumental).ogg', title: 'O Arise, All You Sons' },
  pt: { file: 'A Portuguesa.ogg', title: 'A Portuguesa' },
  pw: { file: 'Belau rekid (instrumental).oga', title: 'Belau rekid' },
  ru: { file: 'National anthem of Russia, performed by the United States Navy Band.wav', title: 'State Anthem of the Russian Federation' },
  sn: { file: 'National Anthem of Senegal.ogg', title: 'Le Lion rouge' },
  tg: { file: 'Togolese national anthem, performed by the United States Navy Band.ogg', title: 'Terre de nos aïeux' },
  tt: { file: 'Forged from the Love of Liberty (instrumental).ogg', title: 'Forged from the Love of Liberty' },
  ua: { file: 'Ukrainian National Anthem played by U.S. Navy Band.mp3', title: 'Shche ne vmerla Ukrainy' },
  vn: { file: 'National Anthem of Vietnam.ogg', title: 'Tiến Quân Ca' },
  ws: { file: 'SamoaAnthem.ogg', title: 'The Banner of Freedom' },
  zw: { file: 'National Anthem of Zimbabwe, performed by the Royal Australian Navy Band.ogg', title: 'National Anthem of Zimbabwe' },
};
