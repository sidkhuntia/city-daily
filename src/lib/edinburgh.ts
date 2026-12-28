export type District = {
  id: string;
  name: string;
  anchor: string;
  /** [longitude, latitude] */
  center: [number, number];
  postcode: string;
  /** Citylets Q3 2026 average monthly rent in GBP for the whole postcode district */
  one: number;
  two: number;
  character: string;
  morning: string;
  evening: string;
  caution: string;
  sources: { title: string; url: string }[];
};

export const districts: District[] = [
  {
    id: "leith",
    name: "Leith",
    anchor: "Foot of the Walk",
    center: [-3.17176, 55.97054],
    postcode: "EH6",
    one: 1084,
    two: 1382,
    character:
      "Tram-linked streets, with Leith Links and the Water of Leith nearby.",
    morning:
      "Take the tram from Foot of the Walk towards Princes Street, or start on foot with a circuit of Leith Links before heading into town.",
    evening:
      "Follow the Water of Leith Walkway towards the docks while there’s daylight. Check where the path meets your street.",
    caution:
      "In a 2024 council survey, 79% of Leith respondents found pavements wide enough. Some flagged narrow sections. Try your route with a pushchair if you use one.",
    sources: [
      {
        title:
          "City of Edinburgh Council, Leith resident survey (2024), pp. 16–17",
        url: "https://www.edinburgh.gov.uk/downloads/file/35767/attitudinal-survey-report---residents-shops-business-users-wave-2-july2024",
      },
      {
        title: "Edinburgh Trams: Foot of the Walk stop",
        url: "https://edinburghtrams.com/stop/foot-of-the-walk",
      },
      {
        title: "City of Edinburgh Council: Leith Links masterplan",
        url: "https://consultationhub.edinburgh.gov.uk/sfc/leith-links-masterplan",
      },
      {
        title: "Water of Leith Conservation Trust: walkway",
        url: "https://www.waterofleith.org.uk/walkway/",
      },
    ],
  },
  {
    id: "stockbridge",
    name: "Stockbridge",
    anchor: "Raeburn Place at Deanhaugh Street",
    center: [-3.21004, 55.95877],
    postcode: "EH4",
    one: 1232,
    two: 1462,
    character:
      "Local shopping streets beside the Water of Leith, near Inverleith Park.",
    morning:
      "Catch the 29 bus from Raeburn Place towards Frederick Street and Princes Street, or take a walk past the pond in Inverleith Park.",
    evening:
      "Follow the Water of Leith towards Dean Village. For weekend shopping, check the Sunday market dates on Saunders Street.",
    caution:
      "Stockbridge spans EH3 and EH4. Check the flat’s postcode before using the EH4 average. For riverside homes, check the flood map too.",
    sources: [
      {
        title: "Bustimes: Lothian route 29",
        url: "https://bustimes.org/services/29-gorebridge-silverknowes",
      },
      {
        title: "City of Edinburgh Council: Inverleith Park management plan",
        url: "https://www.edinburgh.gov.uk/downloads/file/22591/inverleith-park-management-plan",
      },
      {
        title: "Water of Leith Conservation Trust: walkway",
        url: "https://www.waterofleith.org.uk/walkway/",
      },
      {
        title: "Stockbridge Market: opening times",
        url: "https://www.stockbridgemarket.com/stockbridge.html",
      },
      {
        title: "SEPA: flood maps",
        url: "https://beta.sepa.scot/flooding/flood-maps/",
      },
    ],
  },
  {
    id: "newington",
    name: "Newington",
    anchor: "Newington Road at Salisbury Place",
    center: [-3.17792, 55.93734],
    postcode: "EH9",
    one: 1126,
    two: 1536,
    character: "A busy southside bus corridor within reach of Holyrood Park.",
    morning:
      "Catch Lothian bus 3 or 29 on Newington Road towards Princes Street, or head to the Royal Commonwealth Pool for a swim or gym session.",
    evening:
      "In the lighter months, take a walk around the lochs in Holyrood Park. Check path closures before setting out.",
    caution:
      "Sharing a flat? Check whether it needs a house in multiple occupation (HMO) licence and ask the landlord for details.",
    sources: [
      {
        title: "Bustimes: Lothian route 3",
        url: "https://bustimes.org/services/3-clovenstone-mayfield-or-dalkeith-campus",
      },
      {
        title: "Bustimes: Lothian route 29",
        url: "https://bustimes.org/services/29-gorebridge-silverknowes",
      },
      {
        title: "Edinburgh Leisure: Royal Commonwealth Pool",
        url: "https://www.edinburghleisure.co.uk/venues/royal-commonwealth-pool/",
      },
      {
        title: "Historic Environment Scotland: Holyrood Park",
        url: "https://www.historicenvironment.scot/all/holyrood-park/plan-your-visit/",
      },
      {
        title: "City of Edinburgh Council: HMO licences",
        url: "https://www.edinburgh.gov.uk/directory-record/1099558/houses-in-multiple-occupation-hmo-licence",
      },
    ],
  },
  {
    id: "morningside",
    name: "Morningside",
    anchor: "Morningside Road at Newbattle Terrace",
    center: [-3.20988, 55.93087],
    postcode: "EH10",
    one: 1133,
    two: 1536,
    character:
      "A southside high street with a library and Hermitage woodland nearby.",
    morning:
      "Take the 23 bus towards The Mound and Hanover Street, or run errands along Morningside Road, including a stop at Morningside Library.",
    evening:
      "In daylight, head to the Hermitage of Braid for a woodland walk. Check how far the entrance is from your street.",
    caution:
      "Test your actual commute at peak time. Is the bus stop-to-door walk, including hills, manageable every day?",
    sources: [
      {
        title: "Bustimes: Lothian route 23",
        url: "https://bustimes.org/services/23-greenbank-trinity",
      },
      {
        title: "City of Edinburgh Council: Morningside Library",
        url: "https://www.edinburgh.gov.uk/directory-record/1812915/morningside-library-",
      },
      {
        title: "City of Edinburgh Council, Hermitage of Braid nature reserve",
        url: "https://www.edinburgh.gov.uk/downloads/file/22587/hermitage-of-braid-local-nature-reserve-management-plan-2011---2021",
      },
    ],
  },
  {
    id: "gorgie",
    name: "Gorgie",
    anchor: "Gorgie Road at Robertson Avenue",
    center: [-3.23689, 55.93687],
    postcode: "EH11",
    one: 1030,
    two: 1388,
    character: "Buses connect Gorgie Road with Haymarket and Princes Street.",
    morning:
      "Take Lothian bus 3 or 25 from Gorgie Road via Haymarket to Princes Street, or walk through Saughton’s gardens beside the Water of Leith.",
    evening:
      "Check Gorgie Community Farm’s calendar for a chance to volunteer in the gardens or join a community event.",
    caution:
      "In 2024, people asked the council for safer crossings and cycle routes on Gorgie Road. Does your regular route feel comfortable?",
    sources: [
      {
        title: "Bustimes: Lothian route 3",
        url: "https://bustimes.org/services/3-clovenstone-mayfield-or-dalkeith-campus",
      },
      {
        title: "Bustimes: Lothian route 25",
        url: "https://bustimes.org/services/25-riccarton-restalrig",
      },
      {
        title: "Water of Leith Conservation Trust: walkway",
        url: "https://www.waterofleith.org.uk/walkway/",
      },
      {
        title: "Gorgie Community Farm: visiting",
        url: "https://gorgiecommunityfarm.co.uk/",
      },
      {
        title:
          "City of Edinburgh Council: Dalry and north Gorgie Road engagement report (2024 feedback)",
        url: "https://consultationhub.edinburgh.gov.uk/sfc/dalry-living-well-locally/user_uploads/dalry---living-well-locally---concept-design-engagement-report.pdf",
      },
    ],
  },
];
