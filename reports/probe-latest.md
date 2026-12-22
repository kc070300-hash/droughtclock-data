# College sports probe

# ===== football =====
# ESPN probe: football/college-football

What ESPN returns today. Nothing here changes your data.

## Teams
- no filter: 500 teams; for example Abilene Christian Wildcats (id 2000, ACU); Adams State Grizzlies (id 2001, ADSU); Adrian Bulldogs (id 2003, ADR); Air Force Falcons (id 2005, AF)
  - fields on a team: abbreviation, alternateColor, color, displayName, id, isActive, isAllStar, links, location, logos, name, nickname, shortDisplayName, slug, uid; inactive: 0; last team in the list: Yale Bulldogs
  - raw sample (Kansas Jayhawks): {"abbreviation":"KU","alternateColor":"e8000d","color":"0051ba","displayName":"Kansas Jayhawks","id":"2305","isActive":true,"isAllStar":false,"location":"Kansas","name":"Jayhawks","nickname":"Kansas","shortDisplayName":"Kansas","slug":"kansas-jayhawks","uid":"s:20~l:23~t:2305"}

## Conferences (standings)
- plain: 13 groups, 138 team rows: American Conference (14), Atlantic Coast Conference (17), Big 12 Conference (16), Big Ten Conference (18), Conference USA (10), FBS Independents (2), Mid-American Conference (13), Mountain West Conference (10), Pac-12 Conference (8), Southeastern Conference (16), Sun Belt Conference (0), Sun Belt - East (7), Sun Belt - West (7)
- level=3: 13 groups, 138 team rows: American Conference (14), Atlantic Coast Conference (17), Big 12 Conference (16), Big Ten Conference (18), Conference USA (10), FBS Independents (2), Mid-American Conference (13), Mountain West Conference (10), Pac-12 Conference (8), Southeastern Conference (16), Sun Belt Conference (0), Sun Belt - East (7), Sun Belt - West (7)
- group=50: 0 groups, 0 team rows
- group=80: 13 groups, 138 team rows: American Conference (14), Atlantic Coast Conference (17), Big 12 Conference (16), Big Ten Conference (18), Conference USA (10), FBS Independents (2), Mid-American Conference (13), Mountain West Conference (10), Pac-12 Conference (8), Southeastern Conference (16), Sun Belt Conference (0), Sun Belt - East (7), Sun Belt - West (7)

## Scoreboards (one line per day and filter; ESPN refuses a range of days)
- **20260119, FBS (groups=80)**: 1 games, 1 finished; season type(s) 3; season slug(s) post-season; tournament id(s) 98; round labels: College Football Playoff National Championship Presented by AT&T (1); competition types: Championship (1); example: Miami Hurricanes at Indiana Hoosiers (Final; IU 27 - MIA 21)

# ===== womens-basketball =====
# ESPN probe: basketball/womens-college-basketball

What ESPN returns today. Nothing here changes your data.

## Teams
- no filter: 363 teams; for example Abilene Christian Wildcats (id 2000, ACU); Air Force Falcons (id 2005, AF); Akron Zips (id 2006, AKR); Alabama A&M Bulldogs (id 2010, AAMU)
  - fields on a team: abbreviation, alternateColor, color, displayName, id, isActive, isAllStar, links, location, logos, name, nickname, shortDisplayName, slug, uid; inactive: 0; last team in the list: Youngstown State Penguins
  - raw sample (Montana State Bobcats): {"abbreviation":"MTST","alternateColor":"bc955c","color":"00205c","displayName":"Montana State Bobcats","id":"147","isActive":true,"isAllStar":false,"location":"Montana State","name":"Bobcats","nickname":"Montana St","shortDisplayName":"Montana St","slug":"montana-state-bobcats","uid":"s:40~l:54~t:147"}
- Division I (groups=50): 363 teams; for example Abilene Christian Wildcats (id 2000, ACU); Air Force Falcons (id 2005, AF); Akron Zips (id 2006, AKR); Alabama A&M Bulldogs (id 2010, AAMU)

## Conferences (standings)
- plain: 32 groups, 363 team rows: America East Conference (9), American Conference (13), Atlantic 10 Conference (14), Atlantic Coast Conference (18), Atlantic Sun Conference (8), Big 12 Conference (16), Big East Conference (11), Big Sky Conference (11), Big South Conference (9), Big Ten Conference (18), Big West Conference (12), Coastal Athletic Association (13), Conference USA (10), Horizon League (12), ...
- level=3: 32 groups, 363 team rows: America East Conference (9), American Conference (13), Atlantic 10 Conference (14), Atlantic Coast Conference (18), Atlantic Sun Conference (8), Big 12 Conference (16), Big East Conference (11), Big Sky Conference (11), Big South Conference (9), Big Ten Conference (18), Big West Conference (12), Coastal Athletic Association (13), Conference USA (10), Horizon League (12), ...
- group=50: 32 groups, 363 team rows: America East Conference (9), American Conference (13), Atlantic 10 Conference (14), Atlantic Coast Conference (18), Atlantic Sun Conference (8), Big 12 Conference (16), Big East Conference (11), Big Sky Conference (11), Big South Conference (9), Big Ten Conference (18), Big West Conference (12), Coastal Athletic Association (13), Conference USA (10), Horizon League (12), ...
- group=80: 0 groups, 0 team rows

## Scoreboards (one line per day and filter; ESPN refuses a range of days)
- **20260403, all Division I (groups=50)**: 2 games, 2 finished; season type(s) 3; season slug(s) post-season; tournament id(s) 22; round labels: NCAA Women's Basketball Championship - Final Four (2); competition types: TRNMNT (2); example: South Carolina Gamecocks at UConn Huskies (Final; CONN 48 - SC 62)
- 20260403, no filter: 2 games, 2 finished
- **20260404, all Division I (groups=50)**: 1 games, 1 finished; season type(s) 3; season slug(s) post-season; tournament id(s) 37; round labels: Women's NIT - Championship (1); competition types: TRNMNT (1); example: Illinois State Redbirds at Marshall Thundering Herd (Final; MRSH 66 - ILST 41)
- 20260404, no filter: 0 games
- **20260405, all Division I (groups=50)**: 1 games, 1 finished; season type(s) 3; season slug(s) post-season; tournament id(s) 22; round labels: NCAA Women's Basketball Championship - National Championship (1); competition types: TRNMNT (1); example: South Carolina Gamecocks at UCLA Bruins (Final; UCLA 79 - SC 51)
- 20260405, no filter: 1 games, 1 finished
- **20260319, all Division I (groups=50)**: 30 games, 30 finished; season type(s) 3; season slug(s) post-season; tournament id(s) 62/22/37; round labels: WBIT - 1st Round (16) | Women's NIT - 1st Round (12) | NCAA Women's Basketball Championship - Regional 4 in Sacramento - First Four (2); competition types: TRNMNT (30); example: Eastern Kentucky Colonels at Utah Utes (Final; UTAH 58 - EKU 72)
- 20260319, no filter: 2 games, 2 finished
- **20260320, all Division I (groups=50)**: 18 games, 18 finished; season type(s) 3; season slug(s) post-season; tournament id(s) 22/37; round labels: NCAA Women's Basketball Championship - Regional 2 in Sacramento - 1st Round (6) | NCAA Women's Basketball Championship - Regional 3 in Fort Worth - 1st Round (4) | NCAA Women's Basketball Championship - Regional 4 in Sacramento - 1st Round (4) | NCAA Women's Basketball Championship - Regional 1 in Fort Worth - 1st Round (2) | Women's NIT - 1st Round (2); competition types: TRNMNT (18); example: Missouri State Lady Bears at Texas Longhorns (Final; TEX 87 - MOST 45)
- 20260320, no filter: 16 games, 16 finished
- **20260321, all Division I (groups=50)**: 18 games, 18 finished; season type(s) 3; season slug(s) post-season; tournament id(s) 22/37; round labels: NCAA Women's Basketball Championship - Regional 1 in Fort Worth - 1st Round (6) | NCAA Women's Basketball Championship - Regional 4 in Sacramento - 1st Round (4) | NCAA Women's Basketball Championship - Regional 3 in Fort Worth - 1st Round (4) | NCAA Women's Basketball Championship - Regional 2 in Sacramento - 1st Round (2) | Women's NIT - 1st Round (2); competition types: TRNMNT (18); example: Southern Jaguars at South Carolina Gamecocks (Final; SC 103 - SOU 34)
- 20260321, no filter: 16 games, 16 finished
- **20260322, all Division I (groups=50)**: 21 games, 21 finished; season type(s) 3; season slug(s) post-season; tournament id(s) 62/22/37; round labels: WBIT - 2nd Round (7) | Women's NIT - 2nd Round (6) | NCAA Women's Basketball Championship - Regional 2 in Sacramento - 2nd Round (3) | NCAA Women's Basketball Championship - Regional 3 in Fort Worth - 2nd Round (2) | NCAA Women's Basketball Championship - Regional 4 in Sacramento - 2nd Round (2) | NCAA Women's Basketball Championship - Regional 1 in Fort Worth - 2nd Round (1); competition types: TRNMNT (21); example: Wisconsin Badgers at Miami Hurricanes (Final; MIA 65 - WIS 72)
- 20260322, no filter: 8 games, 8 finished
- **20050403, all Division I (groups=50)**: 2 games, 2 finished; season type(s) 3; season slug(s) post-season; tournament id(s) 22; round labels: FINAL FOUR AT INDIANAPOLIS IN (2); competition types: STD (2); example: Baylor Bears at LSU Tigers (Final; LSU 57 - BAY 68)
- 20050403, no filter: 2 games, 2 finished
- 20050404, all Division I (groups=50): 0 games
- 20050404, no filter: 0 games
- **20050405, all Division I (groups=50)**: 1 games, 1 finished; season type(s) 3; season slug(s) post-season; tournament id(s) 22; round labels: CHAMPIONSHIP AT INDIANAPOLIS IN (1); competition types: STD (1); example: Baylor Bears at Michigan State Spartans (Final; MSU 62 - BAY 84)
- 20050405, no filter: 1 games, 1 finished
- **20010318, all Division I (groups=50)**: 8 games, 8 finished; season type(s) 3; season slug(s) post-season; tournament id(s) none; round labels: none; competition types: STD (8); example: Saint Mary's Gaels at Tennessee Lady Volunteers (Final; TENN 92 - SMC 75)
- 20010318, no filter: 0 games
- **20010319, all Division I (groups=50)**: 8 games, 8 finished; season type(s) 3; season slug(s) post-season; tournament id(s) none; round labels: none; competition types: STD (8); example: Missouri State Lady Bears at Rutgers Scarlet Knights (Final; RUTG 53 - MOST 60)
- 20010319, no filter: 0 games
- 20010320, all Division I (groups=50): 0 games
- 20010320, no filter: 0 games

# ===== baseball =====
# ESPN probe: baseball/college-baseball

What ESPN returns today. Nothing here changes your data.

## Teams
- no filter: 441 teams; for example Abilene Christian Wildcats (id 315, ACU); Air Force Falcons (id 155, AFA); Akron Zips (id 316, AKR); Alabama A&M Bulldogs (id 317, AAMU)
  - fields on a team: abbreviation, color, displayName, id, isActive, isAllStar, links, location, logos, name, nickname, shortDisplayName, slug, uid; inactive: 0; last team in the list: Youngstown State Penguins
  - raw sample (Morehead State Eagles): {"abbreviation":"MORE","color":"29109c","displayName":"Morehead State Eagles","id":"391","isActive":true,"isAllStar":false,"location":"Morehead State","name":"Eagles","nickname":"Morehead St","shortDisplayName":"Morehead St","slug":"morehead-state-eagles","uid":"s:1~l:14~t:391"}
- Division I (groups=50): 441 teams; for example Abilene Christian Wildcats (id 315, ACU); Air Force Falcons (id 155, AFA); Akron Zips (id 316, AKR); Alabama A&M Bulldogs (id 317, AAMU)

## Conferences (standings)
- plain: 1 groups, 86 team rows: NCAA Division I (86)
- level=3: 16 groups, 87 team rows: NCAA Division I (0), American Conference (0), Atlantic Coast Conference (16), Atlantic Sun Conference (0), Big 10 Conference (17), Big 12 Conference (14), Big East Conference (8), Big West Conference (11), Coastal Athletic Association (0), Conference USA (0), Metro Conference (0), Northeast Conference (0), Southeastern Conference (16), Southland Conference (0), ...
- group=50: 0 groups, 0 team rows
- group=80: 0 groups, 0 team rows

## Scoreboards (one line per day and filter; ESPN refuses a range of days)
- 20250620, all Division I (groups=50): 0 games
- 20250620, no filter: 0 games
- 20250621, all Division I (groups=50): 0 games
- 20250621, no filter: 1 games, 1 finished
- 20250622, all Division I (groups=50): 0 games
- 20250622, no filter: 1 games, 1 finished
- 20250623, all Division I (groups=50): 0 games
- 20250623, no filter: 0 games
- 20250624, all Division I (groups=50): 0 games
- 20250624, no filter: 0 games
- 20250530, all Division I (groups=50): 0 games
- 20250530, no filter: 32 games, 32 finished
- 20250531, all Division I (groups=50): 0 games
- 20250531, no filter: 32 games, 32 finished
- 20250601, all Division I (groups=50): 0 games
- 20250601, no filter: 32 games, 32 finished
- 20050620, all Division I (groups=50): 0 games
- 20050620, no filter: 0 games
- 20050621, all Division I (groups=50): 0 games
- 20050621, no filter: 0 games
- 20050622, all Division I (groups=50): 0 games
- 20050622, no filter: 0 games
- 20050623, all Division I (groups=50): 0 games
- 20050623, no filter: 0 games
- 20050624, all Division I (groups=50): 0 games
- 20050624, no filter: 0 games
- 20050625, all Division I (groups=50): 0 games
- 20050625, no filter: 0 games
- 20050626, all Division I (groups=50): 0 games
- 20050626, no filter: 0 games
- 20050627, all Division I (groups=50): 0 games
- 20050627, no filter: 0 games
- 20050628, all Division I (groups=50): 0 games
- 20050628, no filter: 0 games
- 20010601, all Division I (groups=50): 0 games
- 20010601, no filter: 0 games
- 20010602, all Division I (groups=50): 0 games
- 20010602, no filter: 0 games
- 20010603, all Division I (groups=50): 0 games
- 20010603, no filter: 0 games

# ===== softball =====
# ESPN probe: baseball/college-softball

What ESPN returns today. Nothing here changes your data.

## Teams
- no filter: 447 teams; for example Abilene Christian Wildcats (id 669, ACU); Air Force Falcons (id 567, AF); Akron Zips (id 670, AKR); Alabama A&M Bulldogs (id 671, AAMU)
  - fields on a team: abbreviation, displayName, id, isActive, isAllStar, links, location, logos, name, nickname, shortDisplayName, slug, uid; inactive: 0; last team in the list: Youngstown State Penguins
  - raw sample (Missouri Western Griffons): {"abbreviation":"MW","displayName":"Missouri Western Griffons","id":"896","isActive":true,"isAllStar":false,"location":"Missouri Western","name":"Griffons","nickname":"MO Western","shortDisplayName":"MO Western","slug":"missouri-western-griffons","uid":"s:1~l:102~t:896"}
- Division I (groups=50): 447 teams; for example Abilene Christian Wildcats (id 669, ACU); Air Force Falcons (id 567, AF); Akron Zips (id 670, AKR); Alabama A&M Bulldogs (id 671, AAMU)

## Conferences (standings)
- plain: 1 groups, 8 team rows: NCAA Division I (8)
- level=3: 12 groups, 8 team rows: NCAA Division I (0), American Conference (0), Atlantic Coast Conference (0), Atlantic Sun Conference (0), Big 10 Conference (2), Big 12 Conference (1), Conference USA (0), Mountain West Conference (0), Pac 12 Conference (0), Southeastern Conference (5), Sun Belt Conference (0), United Athletic Conference (0)
- group=50: 0 groups, 0 team rows
- group=80: 0 groups, 0 team rows

## Scoreboards (one line per day and filter; ESPN refuses a range of days)
- 20250603, all Division I (groups=50): 0 games
- 20250603, no filter: 0 games
- 20250604, all Division I (groups=50): 0 games
- 20250604, no filter: 1 games, 1 finished
- 20250605, all Division I (groups=50): 0 games
- 20250605, no filter: 1 games, 1 finished
- 20250606, all Division I (groups=50): 0 games
- 20250606, no filter: 1 games, 1 finished
- 20250607, all Division I (groups=50): 0 games
- 20250607, no filter: 0 games
- 20250522, all Division I (groups=50): 0 games
- 20250522, no filter: 2 games, 2 finished
- 20250523, all Division I (groups=50): 0 games
- 20250523, no filter: 8 games, 8 finished
- 20250524, all Division I (groups=50): 0 games
- 20250524, no filter: 7 games, 7 finished
- 20050601, all Division I (groups=50): 0 games
- 20050601, no filter: 0 games
- 20050602, all Division I (groups=50): 0 games
- 20050602, no filter: 0 games
- 20050603, all Division I (groups=50): 0 games
- 20050603, no filter: 0 games
- 20050604, all Division I (groups=50): 0 games
- 20050604, no filter: 0 games
- 20050605, all Division I (groups=50): 0 games
- 20050605, no filter: 0 games
- 20050606, all Division I (groups=50): 0 games
- 20050606, no filter: 0 games
- 20050607, all Division I (groups=50): 0 games
- 20050607, no filter: 0 games
- 20050608, all Division I (groups=50): 0 games
- 20050608, no filter: 0 games
- 20010520, all Division I (groups=50): 0 games
- 20010520, no filter: 0 games
- 20010521, all Division I (groups=50): 0 games
- 20010521, no filter: 0 games
- 20010522, all Division I (groups=50): 0 games
- 20010522, no filter: 0 games

# ===== mens-hockey =====
# ESPN probe: hockey/mens-college-hockey

What ESPN returns today. Nothing here changes your data.

## Teams
- no filter: 116 teams; for example Adrian Bulldogs (id 110134, ADR); Air Force Falcons (id 2005, AF); Alabama Huntsville Chargers (id 2008, AH); Alaska Anchorage Seawolves (id 1, UAA)
  - fields on a team: abbreviation, displayName, id, isActive, isAllStar, links, location, logos, name, nickname, shortDisplayName, slug, uid; inactive: 0; last team in the list: Yale Bulldogs
  - raw sample (New Hampshire Wildcats): {"abbreviation":"UNH","displayName":"New Hampshire Wildcats","id":"160","isActive":true,"isAllStar":false,"location":"New Hampshire","name":"Wildcats","nickname":"New Hampshire","shortDisplayName":"New Hampshire","slug":"new-hampshire-wildcats","uid":"s:70~l:91~t:160"}
- Division I (groups=50): 116 teams; for example Adrian Bulldogs (id 110134, ADR); Air Force Falcons (id 2005, AF); Alabama Huntsville Chargers (id 2008, AH); Alaska Anchorage Seawolves (id 1, UAA)

## Conferences (standings)
- plain: 10 groups, 62 team rows: Atlantic Hockey America (9), Big Ten Conference (7), Central Collegiate Hockey Association (9), College Hockey America (0), East Coast Athletic Conference (12), Hockey East (11), Independent (5), Metro Atlantic Athletic Conference (0), National Collegiate Hockey Conference (9), Northeast 10 Conference (0)
- level=3: 10 groups, 62 team rows: Atlantic Hockey America (9), Big Ten Conference (7), Central Collegiate Hockey Association (9), College Hockey America (0), East Coast Athletic Conference (12), Hockey East (11), Independent (5), Metro Atlantic Athletic Conference (0), National Collegiate Hockey Conference (9), Northeast 10 Conference (0)
- group=50: 0 groups, 0 team rows
- group=80: 0 groups, 0 team rows

## Scoreboards (one line per day and filter; ESPN refuses a range of days)
- 20260409, all Division I (groups=50): 0 games
- 20260409, no filter: 2 games, 2 finished
- 20260410, all Division I (groups=50): 0 games
- 20260410, no filter: 0 games
- 20260411, all Division I (groups=50): 0 games
- 20260411, no filter: 1 games, 1 finished
- 20260326, all Division I (groups=50): 0 games
- 20260326, no filter: 4 games, 4 finished
- 20260327, all Division I (groups=50): 0 games
- 20260327, no filter: 4 games, 4 finished
- 20260328, all Division I (groups=50): 0 games
- 20260328, no filter: 2 games, 2 finished
- 20050407, all Division I (groups=50): 0 games
- 20050407, no filter: 2 games, 2 finished
- 20050408, all Division I (groups=50): 0 games
- 20050408, no filter: 0 games
- 20050409, all Division I (groups=50): 0 games
- 20050409, no filter: 1 games, 1 finished
- 20010405, all Division I (groups=50): 0 games
- 20010405, no filter: 0 games
- 20010406, all Division I (groups=50): 0 games
- 20010406, no filter: 0 games
- 20010407, all Division I (groups=50): 0 games
- 20010407, no filter: 0 games

# ===== womens-hockey =====
# ESPN probe: hockey/womens-college-hockey

What ESPN returns today. Nothing here changes your data.

## Teams
- no filter: 47 teams; for example Assumption Greyhounds (id 127962, ASP); Bemidji State Beavers (id 132, BST); Boston College Eagles (id 103, BC); Boston University Terriers (id 104, BU)
  - fields on a team: abbreviation, displayName, id, isActive, isAllStar, links, location, logos, name, nickname, shortDisplayName, slug, uid; inactive: 0; last team in the list: Yale Bulldogs
  - raw sample (Northeastern Huskies): {"abbreviation":"NE","displayName":"Northeastern Huskies","id":"111","isActive":true,"isAllStar":false,"location":"Northeastern","name":"Huskies","nickname":"Northeastern","shortDisplayName":"Northeastern","slug":"northeastern-huskies","uid":"s:70~l:92~t:111"}
- Division I (groups=50): 47 teams; for example Assumption Greyhounds (id 127962, ASP); Bemidji State Beavers (id 132, BST); Boston College Eagles (id 103, BC); Boston University Terriers (id 104, BU)

## Conferences (standings)
- plain: 0 groups, 45 team rows
- level=3: 0 groups, 45 team rows
- group=50: 0 groups, 0 team rows
- group=80: 0 groups, 0 team rows

## Scoreboards (one line per day and filter; ESPN refuses a range of days)
- 20260319, all Division I (groups=50): 0 games
- 20260319, no filter: 0 games
- 20260320, all Division I (groups=50): 0 games
- 20260320, no filter: 2 games, 2 finished
- 20260321, all Division I (groups=50): 0 games
- 20260321, no filter: 0 games
- 20260322, all Division I (groups=50): 0 games
- 20260322, no filter: 1 games, 1 finished
- 20260305, all Division I (groups=50): 0 games
- 20260305, no filter: 2 games, 2 finished
- 20260306, all Division I (groups=50): 0 games
- 20260306, no filter: 2 games, 2 finished
- 20260307, all Division I (groups=50): 0 games
- 20260307, no filter: 5 games, 5 finished
- 20260308, all Division I (groups=50): 0 games
- 20260308, no filter: 0 games
- 20060316, all Division I (groups=50): 0 games
- 20060316, no filter: 0 games
- 20060317, all Division I (groups=50): 0 games
- 20060317, no filter: 0 games
- 20060318, all Division I (groups=50): 0 games
- 20060318, no filter: 0 games
- 20060319, all Division I (groups=50): 0 games
- 20060319, no filter: 0 games

# ===== mens-soccer =====
# ESPN probe: soccer/usa.ncaa.m.1

What ESPN returns today. Nothing here changes your data.

## Teams
- no filter: 271 teams; for example Adrian (id 131217, ADR); Air Force Falcons (id 5718, AF); Akron Zips (id 5640, AKR); American International (id 131320, AIC)
  - fields on a team: abbreviation, alternateColor, color, displayName, id, isActive, isAllStar, links, location, logos, name, nickname, shortDisplayName, slug, uid; inactive: 0; last team in the list: Yale Bulldogs
  - raw sample (Mount St. Mary's Mountaineers): {"abbreviation":"MSM","alternateColor":"FFFFFF","color":"002F6C","displayName":"Mount St. Mary's Mountaineers","id":"5710","isActive":true,"isAllStar":false,"location":"Mount St. Mary's","name":"Mount St. Mary's","nickname":"Mountaineers","shortDisplayName":"Mount St. Marys","slug":"usa.mount-st-marys-md","uid":"s:600~t:5710"}
- Division I (groups=50): 271 teams; for example Adrian (id 131217, ADR); Air Force Falcons (id 5718, AF); Akron Zips (id 5640, AKR); American International (id 131320, AIC)

## Conferences (standings)
- plain: 0 groups, 0 team rows
- level=3: 0 groups, 0 team rows
- group=50: 0 groups, 0 team rows
- group=80: 0 groups, 0 team rows

## Scoreboards (one line per day and filter; ESPN refuses a range of days)
- **20251205, no filter**: 1 games, 1 finished; season type(s) 13340; season slug(s) 2025-ncaa-division-i-men; tournament id(s) none; round labels: none; competition types: undefined (1); example: Furman at Portland (Full Time; PORT 0 - FUR 1)
- **20251206, no filter**: 3 games, 3 finished; season type(s) 13340; season slug(s) 2025-ncaa-division-i-men; tournament id(s) none; round labels: none; competition types: undefined (3); example: Saint Louis at Akron (Full Time; AKR 2 - SLU 3)
- 20251207, no filter: 0 games
- 20251208, no filter: 0 games
- **20251114, no filter**: 2 games, 2 finished; season type(s) 13340; season slug(s) 2025-ncaa-division-i-men; tournament id(s) none; round labels: none; competition types: undefined (2); example: San Francisco at Seattle U (Full Time; SEA 3 - SF 2)
- **20251115, no filter**: 13 games, 13 finished; season type(s) 13340; season slug(s) 2025-ncaa-division-i-men; tournament id(s) none; round labels: Lafayette win 4-1 on penalties (1) | Lindenwood win 4-2 on penalties (1); competition types: undefined (13); example: Purdue Fort Wayne at Cleveland State (Final Second Overtime; CLE 1 - PFW 0)
- **20251116, no filter**: 11 games, 11 finished; season type(s) 13340; season slug(s) 2025-ncaa-division-i-men; tournament id(s) none; round labels: Saint Louis win 5-4 on penalties (1); competition types: undefined (11); example: Cornell at Princeton (Full Time; PRIN 2 - COR 0)
- 20251117, no filter: 0 games
- **20051209, no filter**: 2 games, 2 finished; season type(s) 1560; season slug(s) 2005-ncaa-division-i-men; tournament id(s) none; round labels: none; competition types: undefined (2); example: SMU at Maryland (Full Time; MD 1 - SMU 0)
- 20051210, no filter: 0 games
- **20051211, no filter**: 1 games, 1 finished; season type(s) 1560; season slug(s) 2005-ncaa-division-i-men; tournament id(s) none; round labels: none; competition types: undefined (1); example: New Mexico at Maryland (Full Time; MD 1 - UNM 0)
- 20011207, no filter: 0 games
- 20011208, no filter: 0 games
- 20011209, no filter: 0 games

# ===== womens-soccer =====
# ESPN probe: soccer/usa.ncaa.w.1

What ESPN returns today. Nothing here changes your data.

## Teams
- no filter: 418 teams; for example Abilene Christian Wildcats (id 17590, ACU); Adelphi Panthers (id 20356, ADPH); Air Force Falcons (id 20442, AF); Akron Zips (id 20364, AKR)
  - fields on a team: abbreviation, alternateColor, color, displayName, id, isActive, isAllStar, links, location, logos, name, nickname, shortDisplayName, slug, uid; inactive: 0; last team in the list: Youngstown State Penguins
  - raw sample (NJIT Highlanders): {"abbreviation":"NJIT","alternateColor":"000000","color":"000000","displayName":"NJIT Highlanders","id":"21102","isActive":true,"isAllStar":false,"location":"NJIT","name":"NJIT","nickname":"Highlanders","shortDisplayName":"NJIT","slug":"njit","uid":"s:600~t:21102"}
- Division I (groups=50): 418 teams; for example Abilene Christian Wildcats (id 17590, ACU); Adelphi Panthers (id 20356, ADPH); Air Force Falcons (id 20442, AF); Akron Zips (id 20364, AKR)

## Conferences (standings)
- plain: 0 groups, 0 team rows
- level=3: 0 groups, 0 team rows
- group=50: 0 groups, 0 team rows
- group=80: 0 groups, 0 team rows

## Scoreboards (one line per day and filter; ESPN refuses a range of days)
- **20251205, no filter**: 2 games, 2 finished; season type(s) 13347; season slug(s) 2025-ncaa-division-i-women; tournament id(s) none; round labels: none; competition types: undefined (2); example: Florida State at TCU (Full Time; TCU 0 - FSU 1)
- 20251206, no filter: 0 games
- 20251207, no filter: 0 games
- **20251208, no filter**: 1 games, 1 finished; season type(s) 13341; season slug(s) college-cup; tournament id(s) none; round labels: none; competition types: undefined (1); example: Florida State at Stanford (Full Time; STAN 0 - FSU 1)
- 20251113, no filter: 0 games
- **20251114, no filter**: 25 games, 25 finished; season type(s) 13346/13347; season slug(s) first-round/2025-ncaa-division-i-women; tournament id(s) none; round labels: Alabama win 3-1 on penalties (1) | BYU win 7-6 on penalties (1); competition types: undefined (25); example: Ohio State at Georgia (Full Time; UGA 0 - OSU 2)
- **20251115, no filter**: 7 games, 7 finished; season type(s) 13347; season slug(s) 2025-ncaa-division-i-women; tournament id(s) none; round labels: Louisville win 5-4 on penalties (1); competition types: undefined (7); example: Kentucky at Louisville (Final Score - After Penalties; LOU 1 - UK 1)
- 20251116, no filter: 0 games
- **20051202, no filter**: 2 games, 2 finished; season type(s) 1563; season slug(s) 2005-ncaa-division-i-women; tournament id(s) none; round labels: none; competition types: undefined (2); example: Penn State at Portland (Full Time; PORT 0 - PSU 0)
- 20051203, no filter: 0 games
- **20051204, no filter**: 1 games, 1 finished; season type(s) 1563; season slug(s) 2005-ncaa-division-i-women; tournament id(s) none; round labels: none; competition types: undefined (1); example: Portland at UCLA (Full Time; UCLA 0 - PORT 3)
- 20011207, no filter: 0 games
- 20011208, no filter: 0 games
- 20011209, no filter: 0 games

# ===== womens-volleyball =====
# ESPN probe: volleyball/womens-college-volleyball

What ESPN returns today. Nothing here changes your data.

## Teams
- no filter: 351 teams; for example Abilene Christian Wildcats (id 2000, ACU); Air Force Falcons (id 2005, AF); Akron Zips (id 2006, AKR); Alabama A&M Bulldogs (id 2010, AAMU)
  - fields on a team: abbreviation, alternateColor, color, displayName, id, isActive, isAllStar, links, location, logos, name, nickname, shortDisplayName, slug, uid; inactive: 0; last team in the list: Youngstown State Penguins
  - raw sample (Morgan State Bears): {"abbreviation":"MORG","alternateColor":"f47937","color":"0505aa","displayName":"Morgan State Bears","id":"2415","isActive":true,"isAllStar":false,"location":"Morgan State","name":"Bears","nickname":"Morgan St","shortDisplayName":"Morgan St","slug":"morgan-state-bears","uid":"s:400~l:402~t:2415"}
- Division I (groups=50): 351 teams; for example Abilene Christian Wildcats (id 2000, ACU); Air Force Falcons (id 2005, AF); Akron Zips (id 2006, AKR); Alabama A&M Bulldogs (id 2010, AAMU)

## Conferences (standings)
- plain: 2 groups, 344 team rows: NCAA Division I (344), Non-NCAA Division I (0)
- level=3: 36 groups, 347 team rows: NCAA Division I (0), America East Conference (6), American Conference (13), Atlantic 10 Conference (10), Atlantic Coast Conference (18), Atlantic Sun Conference (8), Big 12 Conference (15), Big East Conference (11), Big Sky Conference (11), Big South Conference (8), Big Ten Conference (18), Big West Conference (12), Colonial Athletic Association (11), Conference USA (10), ...
- group=50: 0 groups, 8 team rows
- group=80: 0 groups, 0 team rows

## Scoreboards (one line per day and filter; ESPN refuses a range of days)
- 20251218, all Division I (groups=50): 0 games
- 20251218, no filter: 2 games, 2 finished
- 20251219, all Division I (groups=50): 0 games
- 20251219, no filter: 0 games
- 20251220, all Division I (groups=50): 0 games
- 20251220, no filter: 0 games
- 20251221, all Division I (groups=50): 0 games
- 20251221, no filter: 1 games, 1 finished
- 20251205, all Division I (groups=50): 0 games
- 20251205, no filter: 24 games, 24 finished
- 20251206, all Division I (groups=50): 0 games
- 20251206, no filter: 8 games, 8 finished
- 20251207, all Division I (groups=50): 0 games
- 20251207, no filter: 0 games
- 20051215, all Division I (groups=50): 0 games
- 20051215, no filter: 0 games
- 20051216, all Division I (groups=50): 0 games
- 20051216, no filter: 0 games
- 20051217, all Division I (groups=50): 0 games
- 20051217, no filter: 0 games
- 20011213, all Division I (groups=50): 0 games
- 20011213, no filter: 0 games
- 20011214, all Division I (groups=50): 0 games
- 20011214, no filter: 0 games
- 20011215, all Division I (groups=50): 0 games
- 20011215, no filter: 0 games

# ===== nrl =====
# ESPN probe: rugby-league/3

What ESPN returns today. Nothing here changes your data.

## Teams
- no filter: 19 teams; for example Broncos (id 289195, BRI); Bulldogs (id 289197, CAN); Cowboys (id 289202, NOR); Dolphins (id 289346, DOL)
  - fields on a team: abbreviation, displayName, id, isActive, isAllStar, links, logos, name, shortDisplayName, slug, uid; inactive: 0; last team in the list: Wests Tigers
  - raw sample (Queensland): {"abbreviation":"QUE","displayName":"Queensland","id":"289318","isActive":true,"isAllStar":false,"name":"Queensland","shortDisplayName":"Queensland","slug":"queensland","uid":"s:8088~t:289318"}
- Division I (groups=50): 19 teams; for example Broncos (id 289195, BRI); Bulldogs (id 289197, CAN); Cowboys (id 289202, NOR); Dolphins (id 289346, DOL)

## Conferences (standings)
- plain: 1 groups, 17 team rows: Round-Robin (17)
- level=3: 1 groups, 17 team rows: Round-Robin (17)
- group=50: 1 groups, 17 team rows: Round-Robin (17)
- group=80: 1 groups, 17 team rows: Round-Robin (17)

## Scoreboards (one line per day and filter; ESPN refuses a range of days)
- 20251003, no filter: 0 games
- 20251004, no filter: 0 games
- **20251005, no filter**: 1 games, 1 finished; season type(s) 2; season slug(s) 2025-final-nrl; tournament id(s) none; round labels: none; competition types: undefined (1); example: Storm vs Broncos (Final; MEL 22 - BRI 26)
- 20251006, no filter: 0 games
- 20250919, no filter: 0 games
- **20250920, no filter**: 1 games, 1 finished; season type(s) 2; season slug(s) 2025-final-nrl; tournament id(s) none; round labels: none; competition types: undefined (1); example: Raiders vs Sharks (Final; CAN 12 - CRO 32)
- **20250921, no filter**: 1 games, 1 finished; season type(s) 2; season slug(s) 2025-final-nrl; tournament id(s) none; round labels: none; competition types: undefined (1); example: Bulldogs vs Panthers (Final; CAN 26 - PEN 46)
- 20241004, no filter: 0 games
- 20241005, no filter: 0 games
- **20241006, no filter**: 1 games, 1 finished; season type(s) 2; season slug(s) 2024-final-nrl; tournament id(s) none; round labels: none; competition types: undefined (1); example: Storm vs Panthers (Final; MEL 6 - PEN 14)
- 20241007, no filter: 0 games
- 20150930, no filter: 0 games
- 20151001, no filter: 0 games
- 20151002, no filter: 0 games
- 20151003, no filter: 0 games
- **20151004, no filter**: 1 games, 1 finished; season type(s) 2; season slug(s) 2015-final-nrl; tournament id(s) none; round labels: none; competition types: undefined (1); example: Broncos vs Cowboys (Final; BRI 16 - NOR 17)
- 20050930, no filter: 0 games
- 20051001, no filter: 0 games
- 20051002, no filter: 0 games
- 20051003, no filter: 0 games

