import { describe, expect, it } from "vitest";
import { EXAMPLES, playExample } from "./examples";

describe("exemples de la règle", () => {
  it("se jouent sans erreur et annoncent les bons points", () => {
    const results = EXAMPLES.map((ex) => `${ex.title} → ${playExample(ex).result}`);
    expect(results).toMatchInlineSnapshot(`
      [
        "Une ville terminée → Rouge marque 4 points, et son chevalier revient dans sa réserve.",
        "Un paysan en fin de partie → La pioche est vide : le pré de Rouge touche une ville terminée, il marque 3 points.",
        "La rivière se pose d'abord → Le lac ferme la rivière ; on continue avec les tuiles du jeu de base.",
        "Un pont sur la rivière → La route n'a encore qu'une tuile : elle vaut 1 point pour l'instant, et s'allongera avec le jeu de base.",
        "Le prieur dans un jardin → Le jardin est entouré de 3 tuiles : Rouge marque tout de suite 4 points (1 pour le jardin, 1 par tuile autour) et reprend son prieur.",
        "Le prieur dans une abbaye → L'abbaye a 3 tuiles autour : en fin de partie, le prieur rapporterait 4 points ; entourée de 8, elle en rapportera 9.",
        "Une route avec taverne, terminée → La route a 4 tuiles : avec la taverne, Rouge marque 8 points (2 par tuile au lieu de 1).",
        "Une route avec taverne, inachevée → Fin de partie : la route n'est pas terminée, la taverne ne rapporte rien. Rouge marque 0 point pour elle.",
        "Une ville avec collégiale → La ville est terminée : 5 tuiles, 3 points chacune avec la collégiale. Rouge marque 15 points. Inachevée, elle n'aurait rien rapporté.",
        "Le grand meeple compte pour deux → Rouge a 2 (son grand meeple), Bleu 1 : quand la route sera comptée, seul Rouge marquera.",
        "Des marchandises pour qui ferme la ville → Rouge, majoritaire, marque 6 points. Bleu a fermé la ville : il prend 1 jeton de vin, même sans chevalier.",
        "Le bâtisseur fait rejouer → Rouge rejoue aussitôt un tour complet. Si ce tour-là prolonge encore la route, il n'en gagne pas un troisième.",
        "Le cochon dans le pré → Fin de partie : le pré touche une ville terminée. Avec son cochon, Rouge marque 4 points au lieu de 3.",
        "Atterrir sur une route occupée → Le dé donne 1 : Bleu atterrit 1 tuile plus loin, sur la route de Rouge, même occupée. Ils sont à égalité (Rouge et Bleu) : chacun marquera la route.",
        "Rien où se poser → Le dé donne 3 : 3 tuiles vers l'ouest, il n'y a pas de tuile où se poser. Le meeple retourne dans la réserve de Rouge et son tour s'arrête là.",
      ]
    `)
  });
});
