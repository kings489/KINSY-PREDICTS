/**
 * KINSY PREDICTOR — competition scope.
 *
 * ONLY the competitions below are covered. No domestic cups, no lower
 * divisions. Adding a competition later = adding an entry here.
 *
 * Team tuple shape: [name, short, attack, defense, venue, venueTimezone]
 *  - attack  : goals scored relative to league average (1.00 = average)
 *  - defense : goals conceded relative to league average (lower = better)
 * Strengths are seeded priors; the engine refines them with in-season
 * goals/xG, form, home-away splits, H2H, rest days and table position.
 */

export type TeamSeed = {
  id: string;
  name: string;
  short: string;
  attack: number;
  defense: number;
  venue: string;
  venueTimezone: string;
};

export type CompetitionSeed = {
  code: string;
  name: string;
  country: string;
  flag: string;
  kind: "league" | "uefa";
  tier: number;
  timezone: string;
  avgHomeGoals: number;
  avgAwayGoals: number;
  homeAdvantage: number;
  /** Number of matchdays simulated for this competition. */
  matchdays: number;
  /** Days between matchdays. */
  cadence: number;
  teams: TeamSeed[];
};

type Raw = [string, string, number, number, string, string];

function build(code: string, raw: Raw[]): TeamSeed[] {
  return raw.map(([name, short, attack, defense, venue, venueTimezone]) => ({
    id: `${code.toLowerCase()}-${slug(name)}`,
    name,
    short,
    attack,
    defense,
    venue,
    venueTimezone,
  }));
}

export function slug(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const PL: Raw[] = [
  ["Arsenal", "ARS", 1.95, 0.62, "Emirates Stadium", "Europe/London"],
  ["Manchester City", "MCI", 2.05, 0.78, "Etihad Stadium", "Europe/London"],
  ["Liverpool", "LIV", 1.92, 0.85, "Anfield", "Europe/London"],
  ["Chelsea", "CHE", 1.72, 0.88, "Stamford Bridge", "Europe/London"],
  ["Tottenham Hotspur", "TOT", 1.66, 1.02, "Tottenham Hotspur Stadium", "Europe/London"],
  ["Manchester United", "MUN", 1.48, 1.05, "Old Trafford", "Europe/London"],
  ["Newcastle United", "NEW", 1.55, 0.95, "St James' Park", "Europe/London"],
  ["Aston Villa", "AVL", 1.45, 1.08, "Villa Park", "Europe/London"],
  ["Brighton & Hove Albion", "BHA", 1.42, 1.1, "Amex Stadium", "Europe/London"],
  ["Brentford", "BRE", 1.38, 1.12, "Gtech Community Stadium", "Europe/London"],
  ["Crystal Palace", "CRY", 1.3, 0.98, "Selhurst Park", "Europe/London"],
  ["Nottingham Forest", "NFO", 1.22, 1.0, "City Ground", "Europe/London"],
  ["Bournemouth", "BOU", 1.35, 1.15, "Vitality Stadium", "Europe/London"],
  ["Fulham", "FUL", 1.28, 1.1, "Craven Cottage", "Europe/London"],
  ["Everton", "EVE", 1.1, 1.05, "Hill Dickinson Stadium", "Europe/London"],
  ["West Ham United", "WHU", 1.12, 1.35, "London Stadium", "Europe/London"],
  ["Sunderland", "SUN", 1.05, 1.12, "Stadium of Light", "Europe/London"],
  ["Leeds United", "LEE", 1.02, 1.28, "Elland Road", "Europe/London"],
  ["Burnley", "BUR", 0.92, 1.3, "Turf Moor", "Europe/London"],
  ["Wolverhampton Wanderers", "WOL", 0.95, 1.45, "Molineux Stadium", "Europe/London"],
];

const SA: Raw[] = [
  ["Inter", "INT", 1.95, 0.7, "San Siro", "Europe/Rome"],
  ["Napoli", "NAP", 1.6, 0.72, "Stadio Diego Armando Maradona", "Europe/Rome"],
  ["Milan", "MIL", 1.7, 0.88, "San Siro", "Europe/Rome"],
  ["Juventus", "JUV", 1.42, 0.75, "Allianz Stadium", "Europe/Rome"],
  ["Roma", "ROM", 1.45, 0.82, "Stadio Olimpico", "Europe/Rome"],
  ["Atalanta", "ATA", 1.68, 0.98, "New Balance Arena", "Europe/Rome"],
  ["Lazio", "LAZ", 1.35, 0.95, "Stadio Olimpico", "Europe/Rome"],
  ["Bologna", "BOL", 1.32, 0.92, "Stadio Renato Dall'Ara", "Europe/Rome"],
  ["Fiorentina", "FIO", 1.3, 1.05, "Stadio Artemio Franchi", "Europe/Rome"],
  ["Como", "COM", 1.25, 0.95, "Stadio Giuseppe Sinigaglia", "Europe/Rome"],
  ["Torino", "TOR", 1.1, 1.08, "Stadio Olimpico Grande Torino", "Europe/Rome"],
  ["Udinese", "UDI", 1.05, 1.1, "Bluenergy Stadium", "Europe/Rome"],
  ["Sassuolo", "SAS", 1.12, 1.3, "Mapei Stadium", "Europe/Rome"],
  ["Cagliari", "CAG", 1.02, 1.2, "Unipol Domus", "Europe/Rome"],
  ["Parma", "PAR", 0.95, 1.15, "Stadio Ennio Tardini", "Europe/Rome"],
  ["Genoa", "GEN", 0.92, 1.18, "Stadio Luigi Ferraris", "Europe/Rome"],
  ["Lecce", "LEC", 0.82, 1.25, "Stadio Via del Mare", "Europe/Rome"],
  ["Cremonese", "CRE", 0.88, 1.22, "Stadio Giovanni Zini", "Europe/Rome"],
  ["Pisa", "PIS", 0.8, 1.3, "Arena Garibaldi", "Europe/Rome"],
  ["Hellas Verona", "VER", 0.85, 1.45, "Stadio Marcantonio Bentegodi", "Europe/Rome"],
];

const LL: Raw[] = [
  ["Real Madrid", "RMA", 2.05, 0.78, "Santiago Bernabéu", "Europe/Madrid"],
  ["Barcelona", "BAR", 2.15, 0.9, "Spotify Camp Nou", "Europe/Madrid"],
  ["Atlético Madrid", "ATM", 1.6, 0.72, "Riyadh Air Metropolitano", "Europe/Madrid"],
  ["Villarreal", "VIL", 1.62, 1.02, "Estadio de la Cerámica", "Europe/Madrid"],
  ["Athletic Club", "ATH", 1.4, 0.85, "San Mamés", "Europe/Madrid"],
  ["Real Betis", "BET", 1.38, 0.98, "Estadio Benito Villamarín", "Europe/Madrid"],
  ["Real Sociedad", "RSO", 1.2, 0.95, "Reale Arena", "Europe/Madrid"],
  ["Espanyol", "ESP", 1.05, 1.05, "RCDE Stadium", "Europe/Madrid"],
  ["Getafe", "GET", 0.92, 0.95, "Coliseum", "Europe/Madrid"],
  ["Elche", "ELC", 1.0, 1.05, "Martínez Valero", "Europe/Madrid"],
  ["Rayo Vallecano", "RAY", 1.05, 1.05, "Estadio de Vallecas", "Europe/Madrid"],
  ["Celta Vigo", "CEL", 1.25, 1.25, "Abanca-Balaídos", "Europe/Madrid"],
  ["Sevilla", "SEV", 1.1, 1.3, "Ramón Sánchez-Pizjuán", "Europe/Madrid"],
  ["Alavés", "ALA", 0.95, 1.15, "Mendizorrotza", "Europe/Madrid"],
  ["Valencia", "VAL", 0.98, 1.2, "Mestalla", "Europe/Madrid"],
  ["Osasuna", "OSA", 0.95, 1.2, "El Sadar", "Europe/Madrid"],
  ["Mallorca", "MLL", 0.9, 1.15, "Estadi Mallorca Son Moix", "Europe/Madrid"],
  ["Girona", "GIR", 1.0, 1.4, "Estadi Montilivi", "Europe/Madrid"],
  ["Levante", "LEV", 0.92, 1.35, "Ciutat de València", "Europe/Madrid"],
  ["Real Oviedo", "OVI", 0.72, 1.25, "Carlos Tartiere", "Europe/Madrid"],
];

const BL: Raw[] = [
  ["Bayern München", "FCB", 2.45, 0.72, "Allianz Arena", "Europe/Berlin"],
  ["Borussia Dortmund", "BVB", 1.75, 1.05, "Signal Iduna Park", "Europe/Berlin"],
  ["RB Leipzig", "RBL", 1.6, 1.05, "Red Bull Arena", "Europe/Berlin"],
  ["Bayer Leverkusen", "B04", 1.72, 1.0, "BayArena", "Europe/Berlin"],
  ["VfB Stuttgart", "VFB", 1.5, 1.15, "MHPArena", "Europe/Berlin"],
  ["Eintracht Frankfurt", "SGE", 1.55, 1.2, "Deutsche Bank Park", "Europe/Berlin"],
  ["Hoffenheim", "TSG", 1.42, 1.25, "PreZero Arena", "Europe/Berlin"],
  ["SC Freiburg", "SCF", 1.28, 1.05, "Europa-Park Stadion", "Europe/Berlin"],
  ["Union Berlin", "FCU", 1.05, 1.1, "Stadion An der Alten Försterei", "Europe/Berlin"],
  ["Werder Bremen", "SVW", 1.25, 1.35, "Weserstadion", "Europe/Berlin"],
  ["Borussia Mönchengladbach", "BMG", 1.15, 1.35, "Borussia-Park", "Europe/Berlin"],
  ["VfL Wolfsburg", "WOB", 1.15, 1.3, "Volkswagen Arena", "Europe/Berlin"],
  ["1. FC Köln", "KOE", 1.15, 1.3, "RheinEnergieStadion", "Europe/Berlin"],
  ["FC Augsburg", "FCA", 1.05, 1.3, "WWK Arena", "Europe/Berlin"],
  ["1. FSV Mainz 05", "M05", 1.0, 1.15, "MEWA ARENA", "Europe/Berlin"],
  ["Hamburger SV", "HSV", 1.0, 1.35, "Volksparkstadion", "Europe/Berlin"],
  ["FC St. Pauli", "STP", 0.85, 1.2, "Millerntor-Stadion", "Europe/Berlin"],
  ["1. FC Heidenheim", "FCH", 0.9, 1.45, "Voith-Arena", "Europe/Berlin"],
];

const L1: Raw[] = [
  ["Paris Saint-Germain", "PSG", 2.2, 0.75, "Parc des Princes", "Europe/Paris"],
  ["Marseille", "OM", 1.75, 1.0, "Orange Vélodrome", "Europe/Paris"],
  ["Monaco", "ASM", 1.6, 1.1, "Stade Louis-II", "Europe/Monaco"],
  ["Lyon", "OL", 1.5, 1.1, "Groupama Stadium", "Europe/Paris"],
  ["Lille", "LOS", 1.4, 0.95, "Decathlon Arena", "Europe/Paris"],
  ["Strasbourg", "RCS", 1.45, 1.15, "Stade de la Meinau", "Europe/Paris"],
  ["Rennes", "SRF", 1.35, 1.2, "Roazhon Park", "Europe/Paris"],
  ["Lens", "RCL", 1.35, 1.0, "Stade Bollaert-Delelis", "Europe/Paris"],
  ["Toulouse", "TFC", 1.15, 1.15, "Stadium de Toulouse", "Europe/Paris"],
  ["Nice", "OGC", 1.15, 1.1, "Allianz Riviera", "Europe/Paris"],
  ["Paris FC", "PFC", 1.1, 1.25, "Stade Jean-Bouin", "Europe/Paris"],
  ["Brest", "SB2", 1.1, 1.25, "Stade Francis-Le Blé", "Europe/Paris"],
  ["Nantes", "FCN", 0.95, 1.3, "Stade de la Beaujoire", "Europe/Paris"],
  ["Angers", "SCO", 0.9, 1.3, "Stade Raymond Kopa", "Europe/Paris"],
  ["Le Havre", "HAC", 0.95, 1.35, "Stade Océane", "Europe/Paris"],
  ["Auxerre", "AJA", 0.9, 1.4, "Stade Abbé-Deschamps", "Europe/Paris"],
  ["Lorient", "FCL", 0.95, 1.45, "Stade du Moustoir", "Europe/Paris"],
  ["Metz", "FCM", 0.8, 1.5, "Stade Saint-Symphorien", "Europe/Paris"],
];

const ED: Raw[] = [
  ["Ajax", "AJA", 1.85, 1.0, "Johan Cruijff ArenA", "Europe/Amsterdam"],
  ["PSV", "PSV", 2.25, 0.85, "Philips Stadion", "Europe/Amsterdam"],
  ["Feyenoord", "FEY", 1.8, 0.98, "De Kuip", "Europe/Amsterdam"],
  ["AZ Alkmaar", "AZ", 1.55, 1.05, "AFAS Stadion", "Europe/Amsterdam"],
  ["FC Twente", "TWE", 1.4, 1.1, "De Grolsch Veste", "Europe/Amsterdam"],
  ["FC Utrecht", "UTR", 1.35, 1.15, "Stadion Galgenwaard", "Europe/Amsterdam"],
  ["NEC Nijmegen", "NEC", 1.4, 1.25, "Goffertstadion", "Europe/Amsterdam"],
  ["Go Ahead Eagles", "GAE", 1.2, 1.2, "De Adelaarshorst", "Europe/Amsterdam"],
  ["Heerenveen", "HEE", 1.15, 1.3, "Abe Lenstra Stadion", "Europe/Amsterdam"],
  ["Sparta Rotterdam", "SPA", 1.1, 1.25, "Sparta Stadion Het Kasteel", "Europe/Amsterdam"],
  ["Groningen", "GRO", 1.05, 1.3, "Euroborg", "Europe/Amsterdam"],
  ["Fortuna Sittard", "FOR", 0.95, 1.35, "Fortuna Sittard Stadion", "Europe/Amsterdam"],
  ["PEC Zwolle", "PEC", 1.0, 1.45, "MAC³PARK stadion", "Europe/Amsterdam"],
  ["Excelsior", "EXC", 0.95, 1.5, "Van Donge & De Roo Stadion", "Europe/Amsterdam"],
  ["FC Volendam", "VOL", 1.0, 1.6, "Kras Stadion", "Europe/Amsterdam"],
  ["NAC Breda", "NAC", 0.9, 1.4, "Rat Verlegh Stadion", "Europe/Amsterdam"],
  ["Heracles Almelo", "HER", 0.9, 1.55, "Erve Asito", "Europe/Amsterdam"],
  ["SC Telstar", "TEL", 0.8, 1.55, "711 Stadion", "Europe/Amsterdam"],
];

const PTL: Raw[] = [
  ["Benfica", "BEN", 1.95, 0.8, "Estádio da Luz", "Europe/Lisbon"],
  ["Sporting CP", "SCP", 1.9, 0.72, "Estádio José Alvalade", "Europe/Lisbon"],
  ["Porto", "POR", 1.85, 0.7, "Estádio do Dragão", "Europe/Lisbon"],
  ["Braga", "BRA", 1.45, 0.98, "Estádio Municipal de Braga", "Europe/Lisbon"],
  ["Vitória SC", "VSC", 1.25, 1.0, "Estádio D. Afonso Henriques", "Europe/Lisbon"],
  ["Famalicão", "FAM", 1.2, 1.05, "Estádio Municipal de Famalicão", "Europe/Lisbon"],
  ["Moreirense", "MOR", 1.1, 1.05, "Parque de Jogos Comendador Joaquim de Almeida Freitas", "Europe/Lisbon"],
  ["Gil Vicente", "GIL", 1.15, 1.2, "Estádio Cidade de Barcelos", "Europe/Lisbon"],
  ["Estoril Praia", "EST", 1.1, 1.25, "Estádio António Coimbra da Mota", "Europe/Lisbon"],
  ["Casa Pia", "CAS", 0.95, 1.15, "Estádio Nacional", "Europe/Lisbon"],
  ["Rio Ave", "RIO", 1.0, 1.3, "Estádio do Rio Ave", "Europe/Lisbon"],
  ["Arouca", "ARO", 1.05, 1.4, "Estádio Municipal de Arouca", "Europe/Lisbon"],
  ["Santa Clara", "STA", 0.95, 1.25, "Estádio de São Miguel", "Atlantic/Azores"],
  ["Nacional", "NAC", 0.9, 1.35, "Estádio da Madeira", "Atlantic/Madeira"],
  ["Estrela Amadora", "AMA", 0.9, 1.35, "Estádio José Gomes", "Europe/Lisbon"],
  ["Alverca", "ALV", 0.95, 1.4, "Complexo Desportivo do FC Alverca", "Europe/Lisbon"],
  ["Tondela", "TON", 0.85, 1.45, "Estádio João Cardoso", "Europe/Lisbon"],
  ["AVS", "AVS", 0.8, 1.5, "Estádio do CD Aves", "Europe/Lisbon"],
];

const SL: Raw[] = [
  ["Galatasaray", "GAL", 2.0, 0.9, "Rams Park", "Europe/Istanbul"],
  ["Fenerbahçe", "FEN", 1.85, 0.92, "Şükrü Saracoğlu Stadium", "Europe/Istanbul"],
  ["Beşiktaş", "BJK", 1.6, 1.1, "Tüpraş Stadium", "Europe/Istanbul"],
  ["Trabzonspor", "TRA", 1.5, 1.1, "Papara Park", "Europe/Istanbul"],
  ["Samsunspor", "SAM", 1.35, 1.05, "Samsun Yeni 19 Mayıs Stadium", "Europe/Istanbul"],
  ["Göztepe", "GOZ", 1.3, 1.0, "Gürsel Aksel Stadium", "Europe/Istanbul"],
  ["Başakşehir", "IBF", 1.25, 1.1, "Başakşehir Fatih Terim Stadium", "Europe/Istanbul"],
  ["Konyaspor", "KON", 1.2, 1.2, "MEDAŞ Konya Büyükşehir Stadium", "Europe/Istanbul"],
  ["Alanyaspor", "ALA", 1.2, 1.25, "Alanya Oba Stadium", "Europe/Istanbul"],
  ["Antalyaspor", "ANT", 1.1, 1.3, "Corendon Airlines Park", "Europe/Istanbul"],
  ["Kocaelispor", "KOC", 1.1, 1.3, "Kocaeli Stadium", "Europe/Istanbul"],
  ["Rizespor", "RIZ", 1.15, 1.4, "Çaykur Didi Stadium", "Europe/Istanbul"],
  ["Gaziantep FK", "GFK", 1.05, 1.3, "Gaziantep Stadium", "Europe/Istanbul"],
  ["Kasımpaşa", "KAS", 1.1, 1.45, "Recep Tayyip Erdoğan Stadium", "Europe/Istanbul"],
  ["Eyüpspor", "EYU", 1.05, 1.35, "Eyüp Stadium", "Europe/Istanbul"],
  ["Gençlerbirliği", "GEN", 0.95, 1.35, "Eryaman Stadium", "Europe/Istanbul"],
  ["Fatih Karagümrük", "FKR", 1.0, 1.5, "Atatürk Olympic Stadium", "Europe/Istanbul"],
  ["Kayserispor", "KAY", 0.95, 1.55, "Kadir Has Stadium", "Europe/Istanbul"],
];

const UCL: Raw[] = [
  ["Real Madrid", "RMA", 2.05, 0.8, "Santiago Bernabéu", "Europe/Madrid"],
  ["Manchester City", "MCI", 2.05, 0.82, "Etihad Stadium", "Europe/London"],
  ["Bayern München", "FCB", 2.4, 0.78, "Allianz Arena", "Europe/Berlin"],
  ["Liverpool", "LIV", 1.9, 0.88, "Anfield", "Europe/London"],
  ["Paris Saint-Germain", "PSG", 2.15, 0.8, "Parc des Princes", "Europe/Paris"],
  ["Inter", "INT", 1.9, 0.72, "San Siro", "Europe/Rome"],
  ["Barcelona", "BAR", 2.1, 0.95, "Spotify Camp Nou", "Europe/Madrid"],
  ["Arsenal", "ARS", 1.95, 0.65, "Emirates Stadium", "Europe/London"],
  ["Chelsea", "CHE", 1.7, 0.9, "Stamford Bridge", "Europe/London"],
  ["Borussia Dortmund", "BVB", 1.75, 1.05, "Signal Iduna Park", "Europe/Berlin"],
  ["Atlético Madrid", "ATM", 1.6, 0.78, "Riyadh Air Metropolitano", "Europe/Madrid"],
  ["Bayer Leverkusen", "B04", 1.65, 1.0, "BayArena", "Europe/Berlin"],
  ["Juventus", "JUV", 1.4, 0.78, "Allianz Stadium", "Europe/Rome"],
  ["Benfica", "BEN", 1.85, 0.9, "Estádio da Luz", "Europe/Lisbon"],
  ["Sporting CP", "SCP", 1.8, 0.8, "Estádio José Alvalade", "Europe/Lisbon"],
  ["Atalanta", "ATA", 1.7, 1.0, "New Balance Arena", "Europe/Rome"],
  ["Napoli", "NAP", 1.55, 0.8, "Stadio Diego Armando Maradona", "Europe/Rome"],
  ["Marseille", "OM", 1.7, 1.05, "Orange Vélodrome", "Europe/Paris"],
  ["PSV", "PSV", 2.1, 1.0, "Philips Stadion", "Europe/Amsterdam"],
  ["Ajax", "AJA", 1.7, 1.15, "Johan Cruijff ArenA", "Europe/Amsterdam"],
  ["Club Brugge", "CLB", 1.5, 1.05, "Jan Breydel Stadium", "Europe/Brussels"],
  ["Galatasaray", "GAL", 1.85, 1.05, "Rams Park", "Europe/Istanbul"],
  ["Bodø/Glimt", "BOD", 1.55, 1.1, "Aspmyra Stadion", "Europe/Oslo"],
  ["Qarabağ", "QAR", 1.35, 1.15, "Tofiq Bahramov Stadium", "Asia/Baku"],
  ["København", "FCK", 1.3, 1.1, "Parken Stadium", "Europe/Copenhagen"],
  ["Slavia Prague", "SLA", 1.35, 1.05, "Fortuna Arena", "Europe/Prague"],
  ["Olympiacos", "OLY", 1.4, 1.1, "Karaiskakis Stadium", "Europe/Athens"],
  ["Pafos FC", "PAF", 1.1, 1.2, "Stelios Kyriakides Stadium", "Asia/Nicosia"],
  ["Union Saint-Gilloise", "USG", 1.3, 1.1, "Joseph Marien Stadium", "Europe/Brussels"],
  ["Tottenham Hotspur", "TOT", 1.65, 1.05, "Tottenham Hotspur Stadium", "Europe/London"],
  ["Newcastle United", "NEW", 1.55, 1.0, "St James' Park", "Europe/London"],
  ["Villarreal", "VIL", 1.6, 1.05, "Estadio de la Cerámica", "Europe/Madrid"],
  ["Athletic Club", "ATH", 1.4, 0.9, "San Mamés", "Europe/Madrid"],
  ["Monaco", "ASM", 1.55, 1.15, "Stade Louis-II", "Europe/Monaco"],
  ["Eintracht Frankfurt", "SGE", 1.5, 1.25, "Deutsche Bank Park", "Europe/Berlin"],
  ["Celtic", "CEL", 1.5, 1.2, "Celtic Park", "Europe/London"],
];

const UEL: Raw[] = [
  ["Aston Villa", "AVL", 1.5, 1.05, "Villa Park", "Europe/London"],
  ["Roma", "ROM", 1.45, 0.85, "Stadio Olimpico", "Europe/Rome"],
  ["Porto", "POR", 1.8, 0.75, "Estádio do Dragão", "Europe/Lisbon"],
  ["Lyon", "OL", 1.5, 1.1, "Groupama Stadium", "Europe/Paris"],
  ["Real Betis", "BET", 1.4, 1.0, "Estadio Benito Villamarín", "Europe/Madrid"],
  ["Stuttgart", "VFB", 1.5, 1.15, "MHPArena", "Europe/Berlin"],
  ["Freiburg", "SCF", 1.3, 1.05, "Europa-Park Stadion", "Europe/Berlin"],
  ["Bologna", "BOL", 1.3, 0.95, "Stadio Renato Dall'Ara", "Europe/Rome"],
  ["Nottingham Forest", "NFO", 1.25, 1.0, "City Ground", "Europe/London"],
  ["Braga", "BRA", 1.45, 1.0, "Estádio Municipal de Braga", "Europe/Lisbon"],
  ["Fenerbahçe", "FEN", 1.8, 0.95, "Şükrü Saracoğlu Stadium", "Europe/Istanbul"],
  ["Rangers", "RAN", 1.5, 1.15, "Ibrox Stadium", "Europe/London"],
  ["Salzburg", "RBS", 1.45, 1.2, "Red Bull Arena Salzburg", "Europe/Vienna"],
  ["Viktoria Plzeň", "PLZ", 1.3, 1.1, "Doosan Arena", "Europe/Prague"],
  ["Feyenoord", "FEY", 1.75, 1.05, "De Kuip", "Europe/Amsterdam"],
  ["Lille", "LOS", 1.4, 1.0, "Decathlon Arena", "Europe/Paris"],
  ["Nice", "OGC", 1.15, 1.15, "Allianz Riviera", "Europe/Paris"],
  ["FC Utrecht", "UTR", 1.3, 1.2, "Stadion Galgenwaard", "Europe/Amsterdam"],
  ["Go Ahead Eagles", "GAE", 1.2, 1.25, "De Adelaarshorst", "Europe/Amsterdam"],
  ["Ferencváros", "FTC", 1.45, 1.15, "Groupama Aréna", "Europe/Budapest"],
  ["Genk", "GNK", 1.5, 1.15, "Cegeka Arena", "Europe/Brussels"],
  ["Midtjylland", "FCM", 1.4, 1.1, "MCH Arena", "Europe/Copenhagen"],
  ["Basel", "FCB", 1.3, 1.15, "St. Jakob-Park", "Europe/Zurich"],
  ["Malmö FF", "MFF", 1.3, 1.2, "Eleda Stadion", "Europe/Stockholm"],
  ["PAOK", "PAOK", 1.35, 1.15, "Toumba Stadium", "Europe/Athens"],
  ["Young Boys", "YB", 1.35, 1.3, "Stadion Wankdorf", "Europe/Zurich"],
  ["Sturm Graz", "STU", 1.3, 1.2, "Merkur Arena", "Europe/Vienna"],
  ["Brann", "BRA", 1.25, 1.25, "Brann Stadion", "Europe/Oslo"],
  ["Dinamo Zagreb", "DZG", 1.4, 1.3, "Stadion Maksimir", "Europe/Zagreb"],
  ["FCSB", "FCS", 1.3, 1.25, "Arena Națională", "Europe/Bucharest"],
  ["Ludogorets", "LUD", 1.35, 1.25, "Huvepharma Arena", "Europe/Sofia"],
  ["Maccabi Tel Aviv", "MTA", 1.25, 1.25, "Bloomfield Stadium", "Asia/Jerusalem"],
  ["Celtic", "CEL", 1.5, 1.2, "Celtic Park", "Europe/London"],
  ["Panathinaikos", "PAO", 1.25, 1.2, "Athens Olympic Stadium", "Europe/Athens"],
  ["Red Star Belgrade", "RSB", 1.45, 1.3, "Rajko Mitić Stadium", "Europe/Belgrade"],
  ["Real Sociedad", "RSO", 1.2, 1.0, "Reale Arena", "Europe/Madrid"],
];

const UECL: Raw[] = [
  ["Fiorentina", "FIO", 1.35, 1.05, "Stadio Artemio Franchi", "Europe/Rome"],
  ["Crystal Palace", "CRY", 1.3, 1.0, "Selhurst Park", "Europe/London"],
  ["AZ Alkmaar", "AZ", 1.5, 1.1, "AFAS Stadion", "Europe/Amsterdam"],
  ["Mainz 05", "M05", 1.05, 1.1, "MEWA ARENA", "Europe/Berlin"],
  ["Strasbourg", "RCS", 1.4, 1.15, "Stade de la Meinau", "Europe/Paris"],
  ["Rayo Vallecano", "RAY", 1.05, 1.05, "Estadio de Vallecas", "Europe/Madrid"],
  ["Legia Warszawa", "LEG", 1.3, 1.2, "Polish Army Stadium", "Europe/Warsaw"],
  ["Lech Poznań", "LPO", 1.3, 1.25, "Enea Stadion", "Europe/Warsaw"],
  ["Shakhtar Donetsk", "SHK", 1.45, 1.25, "Olympiyskiy Stadium", "Europe/Kyiv"],
  ["Sparta Prague", "SPA", 1.35, 1.2, "Generali Arena", "Europe/Prague"],
  ["AEK Athens", "AEK", 1.3, 1.15, "OPAP Arena", "Europe/Athens"],
  ["Rapid Wien", "RAP", 1.25, 1.25, "Allianz Stadion", "Europe/Vienna"],
  ["Shamrock Rovers", "SHA", 1.2, 1.25, "Tallaght Stadium", "Europe/Dublin"],
  ["Aberdeen", "ABE", 1.15, 1.25, "Pittodrie Stadium", "Europe/London"],
  ["Djurgården", "DIF", 1.25, 1.2, "Tele2 Arena", "Europe/Stockholm"],
  ["KuPS Kuopio", "KPS", 1.15, 1.25, "Savon Sanomat Arena", "Europe/Helsinki"],
  ["Rijeka", "RIJ", 1.2, 1.2, "Rujevica Stadium", "Europe/Zagreb"],
  ["Celje", "CEL", 1.2, 1.3, "Stadion Z'dežele", "Europe/Ljubljana"],
  ["Slovan Bratislava", "SLO", 1.35, 1.35, "Tehelné pole", "Europe/Bratislava"],
  ["Universitatea Craiova", "UCV", 1.2, 1.25, "Ion Oblemenco Stadium", "Europe/Bucharest"],
  ["Breiðablik", "BRE", 1.15, 1.35, "Kópavogsvöllur", "Atlantic/Reykjavik"],
  ["Drita", "DRI", 1.0, 1.35, "Fadil Vokrri Stadium", "Europe/Belgrade"],
  ["Lincoln Red Imps", "LIN", 0.85, 1.6, "Victoria Stadium", "Europe/Gibraltar"],
  ["Lausanne-Sport", "LAU", 1.2, 1.25, "Stade de la Tuilière", "Europe/Zurich"],
  ["Häcken", "HAC", 1.25, 1.3, "Bravida Arena", "Europe/Stockholm"],
  ["Sigma Olomouc", "SIG", 1.15, 1.3, "Andrův stadion", "Europe/Prague"],
  ["Noah Yerevan", "NOA", 1.1, 1.35, "Vazgen Sargsyan Stadium", "Asia/Yerevan"],
  ["Raków Częstochowa", "RAK", 1.2, 1.2, "Arena Raków", "Europe/Warsaw"],
  ["Jagiellonia Białystok", "JAG", 1.25, 1.3, "Chorten Arena", "Europe/Warsaw"],
  ["Hamrun Spartans", "HAM", 0.9, 1.5, "Centenary Stadium", "Europe/Malta"],
  ["Shelbourne", "SHE", 1.05, 1.35, "Tolka Park", "Europe/Dublin"],
  ["Shkëndija", "SKE", 1.0, 1.4, "Ecolog Arena", "Europe/Skopje"],
  ["AEK Larnaca", "LARN", 1.1, 1.3, "AEK Arena", "Asia/Nicosia"],
  ["Omonoia", "OMO", 1.15, 1.3, "GSP Stadium", "Asia/Nicosia"],
  ["Dinamo City", "DYN", 1.0, 1.45, "Air Albania Stadium", "Europe/Tirane"],
  ["Ballkani", "BAL", 1.0, 1.45, "Suva Reka City Stadium", "Europe/Belgrade"],
];

export const COMPETITIONS: CompetitionSeed[] = [
  {
    code: "UCL",
    name: "UEFA Champions League",
    country: "Europe",
    flag: "UCL",
    kind: "uefa",
    tier: 1,
    timezone: "Europe/Zurich",
    avgHomeGoals: 1.68,
    avgAwayGoals: 1.36,
    homeAdvantage: 1.14,
    matchdays: 8,
    cadence: 14,
    teams: build("UCL", UCL),
  },
  {
    code: "UEL",
    name: "UEFA Europa League",
    country: "Europe",
    flag: "UEL",
    kind: "uefa",
    tier: 2,
    timezone: "Europe/Zurich",
    avgHomeGoals: 1.62,
    avgAwayGoals: 1.32,
    homeAdvantage: 1.16,
    matchdays: 8,
    cadence: 14,
    teams: build("UEL", UEL),
  },
  {
    code: "UECL",
    name: "UEFA Conference League",
    country: "Europe",
    flag: "UECL",
    kind: "uefa",
    tier: 3,
    timezone: "Europe/Zurich",
    avgHomeGoals: 1.7,
    avgAwayGoals: 1.42,
    homeAdvantage: 1.18,
    matchdays: 6,
    cadence: 14,
    teams: build("UECL", UECL),
  },
  {
    code: "PL",
    name: "Premier League",
    country: "England",
    flag: "ENG",
    kind: "league",
    tier: 1,
    timezone: "Europe/London",
    avgHomeGoals: 1.56,
    avgAwayGoals: 1.3,
    homeAdvantage: 1.2,
    matchdays: 38,
    cadence: 5,
    teams: build("PL", PL),
  },
  {
    code: "SA",
    name: "Serie A",
    country: "Italy",
    flag: "ITA",
    kind: "league",
    tier: 1,
    timezone: "Europe/Rome",
    avgHomeGoals: 1.48,
    avgAwayGoals: 1.28,
    homeAdvantage: 1.22,
    matchdays: 38,
    cadence: 5,
    teams: build("SA", SA),
  },
  {
    code: "LL",
    name: "La Liga",
    country: "Spain",
    flag: "ESP",
    kind: "league",
    tier: 1,
    timezone: "Europe/Madrid",
    avgHomeGoals: 1.45,
    avgAwayGoals: 1.2,
    homeAdvantage: 1.24,
    matchdays: 38,
    cadence: 5,
    teams: build("LL", LL),
  },
  {
    code: "BL",
    name: "Bundesliga",
    country: "Germany",
    flag: "GER",
    kind: "league",
    tier: 1,
    timezone: "Europe/Berlin",
    avgHomeGoals: 1.72,
    avgAwayGoals: 1.42,
    homeAdvantage: 1.18,
    matchdays: 34,
    cadence: 5.5,
    teams: build("BL", BL),
  },
  {
    code: "FL1",
    name: "Ligue 1",
    country: "France",
    flag: "FRA",
    kind: "league",
    tier: 1,
    timezone: "Europe/Paris",
    avgHomeGoals: 1.48,
    avgAwayGoals: 1.28,
    homeAdvantage: 1.22,
    matchdays: 34,
    cadence: 5.5,
    teams: build("FL1", L1),
  },
  {
    code: "ED",
    name: "Eredivisie",
    country: "Netherlands",
    flag: "NED",
    kind: "league",
    tier: 1,
    timezone: "Europe/Amsterdam",
    avgHomeGoals: 1.82,
    avgAwayGoals: 1.4,
    homeAdvantage: 1.2,
    matchdays: 34,
    cadence: 5.5,
    teams: build("ED", ED),
  },
  {
    code: "PTL",
    name: "Primeira Liga",
    country: "Portugal",
    flag: "POR",
    kind: "league",
    tier: 1,
    timezone: "Europe/Lisbon",
    avgHomeGoals: 1.55,
    avgAwayGoals: 1.15,
    homeAdvantage: 1.26,
    matchdays: 34,
    cadence: 5.5,
    teams: build("PTL", PTL),
  },
  {
    code: "SL",
    name: "Süper Lig",
    country: "Türkiye",
    flag: "TUR",
    kind: "league",
    tier: 1,
    timezone: "Europe/Istanbul",
    avgHomeGoals: 1.62,
    avgAwayGoals: 1.38,
    homeAdvantage: 1.28,
    matchdays: 34,
    cadence: 5.5,
    teams: build("SL", SL),
  },
];

export const COMPETITION_BY_CODE = new Map(COMPETITIONS.map((c) => [c.code, c]));

/** UEFA competitions first, then domestic top flights — used for UI ordering. */
export const COMPETITION_ORDER = [
  "UCL",
  "UEL",
  "UECL",
  "PL",
  "SA",
  "LL",
  "BL",
  "FL1",
  "ED",
  "PTL",
  "SL",
];
