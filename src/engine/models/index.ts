// All hand-made models. Each file registers its builders on import.
import "./props";      // candle
import "./furniture";  // bed, nightstand, table, chairs, shelves, room pieces
import "./cake";       // the birthday cake
import "./food";       // toast, lettuce, juice glass, jar
import "./nature";     // vines, flowering plants
import "./doors";      // street door, ice, frost
import "./buildings";  // townhouses, street furniture
import "./tower";      // bell tower pieces
import "./winterProps"; // bathtub, quilt, radio, armchair, clocks, lamps, hammer, boards, nails, basin, bear
import "./chapel";     // the chapel on the hill, snowy pines and rocks, the lychgate, dry-stone walls
import "./frontDoor";  // the hero front door, doorstep props (soup, doormat, bread, bread bike)
import "./townBus";    // the 1950s town bus (folding door, lit interior, driver's seat)
export { models, type Built, type ModelBuilder } from "./registry";
