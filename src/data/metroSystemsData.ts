export interface MetroStationStop {
  name: string;
  lat?: number;
  lng?: number;
  isInterchange?: boolean;
  interchangeLines?: string[];
  railStationCode?: string;
  /** Exact platform mapping keyed by direction terminal name, e.g. { "Miyapur": "Platform 1", "L. B. Nagar": "Platform 2" } */
  platformByTerminal?: Record<string, string>;
}

export interface MetroLineInfo {
  id: string;
  name: string;
  colorHex: string;
  corridor: string;
  lengthKm: string;
  frequency: string;
  firstTrain: string;
  lastTrain: string;
  stops: MetroStationStop[];
}

export interface MetroCitySystem {
  id: string;
  city: string;
  state: string;
  operator: string;
  fareRange: string;
  ticketApps: string;
  suburbanHint?: string;
  railHubCode?: string;
  centerLat?: number;
  centerLng?: number;
  lines: MetroLineInfo[];
}

export const METRO_SYSTEMS: MetroCitySystem[] = [
  {
    "id": "hyderabad",
    "city": "Hyderabad",
    "state": "Telangana",
    "operator": "L&T Hyderabad Metro Rail (HMRL)",
    "fareRange": "₹10 – ₹60",
    "ticketApps": "TSavaari • Paytm • WhatsApp • NCMC",
    "suburbanHint": "Integrated with Hyderabad MMTS at Secunderabad (East/West), Begumpet, Lakdi-ka-pul & Bharat Nagar",
    "railHubCode": "SC",
    "centerLat": 17.425,
    "centerLng": 78.465,
    "lines": [
      {
        "id": "hyd-red",
        "name": "Red Line",
        "colorHex": "#ef4444",
        "corridor": "Miyapur ↔ L. B. Nagar",
        "lengthKm": "29.2 km (27 stations)",
        "frequency": "4–7 min peak",
        "firstTrain": "06:00 AM",
        "lastTrain": "11:00 PM",
        "stops": [
          {
            "name": "Miyapur",
            "lat": 17.4966,
            "lng": 78.3728
          },
          {
            "name": "JNTU College",
            "lat": 17.4987,
            "lng": 78.3888
          },
          {
            "name": "KPHB Colony",
            "lat": 17.4938,
            "lng": 78.4017
          },
          {
            "name": "Kukatpally",
            "lat": 17.4851,
            "lng": 78.4116
          },
          {
            "name": "Dr. B.R. Ambedkar Balanagar",
            "lat": 17.4765,
            "lng": 78.4222
          },
          {
            "name": "Moosapet",
            "lat": 17.4718,
            "lng": 78.4262
          },
          {
            "name": "Bharat Nagar",
            "lat": 17.4641,
            "lng": 78.4301,
            "railStationCode": "BTNR"
          },
          {
            "name": "Erragadda",
            "lat": 17.4569,
            "lng": 78.4337
          },
          {
            "name": "ESI Hospital",
            "lat": 17.4488,
            "lng": 78.4384
          },
          {
            "name": "SR Nagar",
            "lat": 17.4408,
            "lng": 78.4426
          },
          {
            "name": "Ameerpet",
            "lat": 17.4348,
            "lng": 78.448,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "L. B. Nagar": "Platform 1",
              "Miyapur": "Platform 2"
            }
          },
          {
            "name": "Punjagutta",
            "lat": 17.4288,
            "lng": 78.4512
          },
          {
            "name": "Irrum Manzil",
            "lat": 17.4203,
            "lng": 78.4565
          },
          {
            "name": "Khairatabad",
            "lat": 17.4109,
            "lng": 78.4609,
            "railStationCode": "KQD"
          },
          {
            "name": "Lakdi-ka-pul",
            "lat": 17.4048,
            "lng": 78.4644,
            "railStationCode": "LKPL"
          },
          {
            "name": "Assembly",
            "lat": 17.3977,
            "lng": 78.4705
          },
          {
            "name": "Nampally",
            "lat": 17.3921,
            "lng": 78.4697,
            "railStationCode": "HYB"
          },
          {
            "name": "Gandhi Bhavan",
            "lat": 17.3863,
            "lng": 78.4733
          },
          {
            "name": "Osmania Medical College",
            "lat": 17.3819,
            "lng": 78.4789
          },
          {
            "name": "MG Bus Station (MGBS)",
            "lat": 17.3782,
            "lng": 78.481,
            "isInterchange": true,
            "interchangeLines": [
              "Green Line"
            ],
            "platformByTerminal": {
              "L. B. Nagar": "Platform 1",
              "Miyapur": "Platform 2"
            }
          },
          {
            "name": "Malakpet",
            "lat": 17.3772,
            "lng": 78.494,
            "railStationCode": "MXT"
          },
          {
            "name": "New Market",
            "lat": 17.3734,
            "lng": 78.5032
          },
          {
            "name": "Musarambagh",
            "lat": 17.3711,
            "lng": 78.5117
          },
          {
            "name": "Dilsukhnagar",
            "lat": 17.3688,
            "lng": 78.5256
          },
          {
            "name": "Chaitanyapuri",
            "lat": 17.368,
            "lng": 78.5359
          },
          {
            "name": "Victoria Memorial",
            "lat": 17.3612,
            "lng": 78.5439
          },
          {
            "name": "L. B. Nagar",
            "lat": 17.3457,
            "lng": 78.5522
          }
        ]
      },
      {
        "id": "hyd-blue",
        "name": "Blue Line",
        "colorHex": "#3b82f6",
        "corridor": "Nagole ↔ Raidurg",
        "lengthKm": "27.0 km (23 stations)",
        "frequency": "4–7 min peak",
        "firstTrain": "06:00 AM",
        "lastTrain": "11:00 PM",
        "stops": [
          {
            "name": "Nagole",
            "lat": 17.391,
            "lng": 78.5594
          },
          {
            "name": "Uppal",
            "lat": 17.3984,
            "lng": 78.5599
          },
          {
            "name": "Stadium",
            "lat": 17.4063,
            "lng": 78.5535
          },
          {
            "name": "NGRI",
            "lat": 17.4148,
            "lng": 78.5462
          },
          {
            "name": "Habsiguda",
            "lat": 17.4201,
            "lng": 78.5393
          },
          {
            "name": "Tarnaka",
            "lat": 17.4278,
            "lng": 78.5322
          },
          {
            "name": "Mettuguda",
            "lat": 17.4357,
            "lng": 78.5197
          },
          {
            "name": "Secunderabad East",
            "lat": 17.4337,
            "lng": 78.5016,
            "railStationCode": "SC"
          },
          {
            "name": "JBS Parade Ground",
            "lat": 17.4435,
            "lng": 78.4976,
            "isInterchange": true,
            "interchangeLines": [
              "Green Line"
            ],
            "platformByTerminal": {
              "Nagole": "Platform 1",
              "Raidurg": "Platform 2"
            }
          },
          {
            "name": "Paradise",
            "lat": 17.4436,
            "lng": 78.4852
          },
          {
            "name": "Rasoolpura",
            "lat": 17.4431,
            "lng": 78.4754
          },
          {
            "name": "Prakash Nagar",
            "lat": 17.4418,
            "lng": 78.4666
          },
          {
            "name": "Begumpet",
            "lat": 17.4377,
            "lng": 78.4567,
            "railStationCode": "BMT"
          },
          {
            "name": "Ameerpet",
            "lat": 17.4348,
            "lng": 78.448,
            "isInterchange": true,
            "interchangeLines": [
              "Red Line"
            ],
            "platformByTerminal": {
              "Raidurg": "Platform 3",
              "Nagole": "Platform 4"
            }
          },
          {
            "name": "Madhura Nagar",
            "lat": 17.4373,
            "lng": 78.4379
          },
          {
            "name": "Yusufguda",
            "lat": 17.4351,
            "lng": 78.4267
          },
          {
            "name": "Jubilee Hills Road No. 5",
            "lat": 17.4301,
            "lng": 78.4229
          },
          {
            "name": "Jubilee Hills Check Post",
            "lat": 17.4287,
            "lng": 78.4126
          },
          {
            "name": "Peddamma Gudi",
            "lat": 17.4307,
            "lng": 78.4083
          },
          {
            "name": "Madhapur",
            "lat": 17.4372,
            "lng": 78.3982
          },
          {
            "name": "Durgam Cheruvu",
            "lat": 17.4426,
            "lng": 78.3877
          },
          {
            "name": "Hitec City",
            "lat": 17.4489,
            "lng": 78.3832,
            "railStationCode": "HTCY"
          },
          {
            "name": "Raidurg",
            "lat": 17.4422,
            "lng": 78.3772
          }
        ]
      },
      {
        "id": "hyd-green",
        "name": "Green Line",
        "colorHex": "#22c55e",
        "corridor": "JBS Parade Ground ↔ MG Bus Station (MGBS)",
        "lengthKm": "11.0 km (9 stations)",
        "frequency": "6–9 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "11:00 PM",
        "stops": [
          {
            "name": "JBS Parade Ground",
            "lat": 17.4435,
            "lng": 78.4976,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "JBS Parade Ground": "Platform 1",
              "MG Bus Station (MGBS)": "Platform 2"
            }
          },
          {
            "name": "Secunderabad West",
            "lat": 17.4338,
            "lng": 78.4987,
            "railStationCode": "SC"
          },
          {
            "name": "Gandhi Hospital",
            "lat": 17.4256,
            "lng": 78.5015
          },
          {
            "name": "Musheerabad",
            "lat": 17.4193,
            "lng": 78.5003
          },
          {
            "name": "RTC X Roads",
            "lat": 17.4069,
            "lng": 78.4969
          },
          {
            "name": "Chikkadpally",
            "lat": 17.4005,
            "lng": 78.4949
          },
          {
            "name": "Narayanguda",
            "lat": 17.3944,
            "lng": 78.4902
          },
          {
            "name": "Sultan Bazaar",
            "lat": 17.3869,
            "lng": 78.4838
          },
          {
            "name": "MG Bus Station (MGBS)",
            "lat": 17.3782,
            "lng": 78.481,
            "isInterchange": true,
            "interchangeLines": [
              "Red Line"
            ],
            "platformByTerminal": {
              "JBS Parade Ground": "Platform 3",
              "MG Bus Station (MGBS)": "Platform 4"
            }
          }
        ]
      }
    ]
  },
  {
    "id": "delhi-ncr",
    "city": "Delhi NCR",
    "state": "Delhi / UP / Haryana",
    "operator": "DMRC • NMRC • Rapid Metro Gurugram",
    "fareRange": "₹10 – ₹60",
    "ticketApps": "DMRC Momentum 2.0 • Paytm • WhatsApp • NCMC",
    "suburbanHint": "Covers all Delhi Metro lines, Noida Aqua Line & Gurugram Rapid Metro",
    "railHubCode": "NDLS",
    "centerLat": 28.6328,
    "centerLng": 77.2197,
    "lines": [
      {
        "id": "del-red",
        "name": "Red Line",
        "colorHex": "#ef4444",
        "corridor": "Shaheed Sthal (New Bus Adda) ↔ Rithala",
        "lengthKm": "34.5 km (29 stations)",
        "frequency": "4–6 min peak",
        "firstTrain": "05:30 AM",
        "lastTrain": "11:30 PM",
        "stops": [
          {
            "name": "Shaheed Sthal (New Bus Adda)",
            "lat": 28.6754,
            "lng": 77.4126
          },
          {
            "name": "Hindon River",
            "lat": 28.6742,
            "lng": 77.4024
          },
          {
            "name": "Arthala",
            "lat": 28.6757,
            "lng": 77.3916
          },
          {
            "name": "Mohan Nagar",
            "lat": 28.678,
            "lng": 77.3842
          },
          {
            "name": "Shyam Park",
            "lat": 28.6805,
            "lng": 77.3736
          },
          {
            "name": "Major Mohit Sharma Rajendra Nagar",
            "lat": 28.682,
            "lng": 77.3622
          },
          {
            "name": "Raj Bagh",
            "lat": 28.6806,
            "lng": 77.3502
          },
          {
            "name": "Shaheed Nagar",
            "lat": 28.6778,
            "lng": 77.3388
          },
          {
            "name": "Dilshad Garden",
            "lat": 28.6751,
            "lng": 77.3219
          },
          {
            "name": "Jhilmil",
            "lat": 28.6759,
            "lng": 77.3113
          },
          {
            "name": "Mansarovar Park",
            "lat": 28.677,
            "lng": 77.2954
          },
          {
            "name": "Shahdara",
            "lat": 28.6732,
            "lng": 77.2831,
            "railStationCode": "DSA"
          },
          {
            "name": "Welcome",
            "lat": 28.6718,
            "lng": 77.2711,
            "isInterchange": true,
            "interchangeLines": [
              "Pink Line"
            ],
            "platformByTerminal": {
              "Rithala": "Platform 1",
              "Shaheed Sthal (New Bus Adda)": "Platform 2"
            }
          },
          {
            "name": "Seelampur",
            "lat": 28.6695,
            "lng": 77.2604
          },
          {
            "name": "Shastri Park",
            "lat": 28.6683,
            "lng": 77.2504
          },
          {
            "name": "Kashmere Gate",
            "lat": 28.6677,
            "lng": 77.2283,
            "isInterchange": true,
            "interchangeLines": [
              "Yellow Line",
              "Violet Line"
            ],
            "platformByTerminal": {
              "Rithala": "Platform 3",
              "Shaheed Sthal (New Bus Adda)": "Platform 4"
            }
          },
          {
            "name": "Tis Hazari",
            "lat": 28.6644,
            "lng": 77.2148
          },
          {
            "name": "Pul Bangash",
            "lat": 28.6631,
            "lng": 77.2023
          },
          {
            "name": "Pratap Nagar",
            "lat": 28.6661,
            "lng": 77.195
          },
          {
            "name": "Shastri Nagar",
            "lat": 28.6701,
            "lng": 77.1818
          },
          {
            "name": "Inderlok",
            "lat": 28.6731,
            "lng": 77.1703,
            "isInterchange": true,
            "interchangeLines": [
              "Green Line"
            ],
            "platformByTerminal": {
              "Rithala": "Platform 1",
              "Shaheed Sthal (New Bus Adda)": "Platform 2"
            }
          },
          {
            "name": "Kanhaiya Nagar",
            "lat": 28.6807,
            "lng": 77.1639
          },
          {
            "name": "Keshav Puram",
            "lat": 28.6872,
            "lng": 77.1593
          },
          {
            "name": "Netaji Subhash Place",
            "lat": 28.6925,
            "lng": 77.1521,
            "isInterchange": true,
            "interchangeLines": [
              "Pink Line"
            ],
            "platformByTerminal": {
              "Rithala": "Platform 1",
              "Shaheed Sthal (New Bus Adda)": "Platform 2"
            }
          },
          {
            "name": "Kohat Enclave",
            "lat": 28.6963,
            "lng": 77.1472
          },
          {
            "name": "Pitampura",
            "lat": 28.7032,
            "lng": 77.1408
          },
          {
            "name": "Rohini East",
            "lat": 28.7088,
            "lng": 77.1264
          },
          {
            "name": "Rohini West",
            "lat": 28.7118,
            "lng": 77.1154
          },
          {
            "name": "Rithala",
            "lat": 28.7176,
            "lng": 77.1084
          }
        ]
      },
      {
        "id": "del-yellow",
        "name": "Yellow Line",
        "colorHex": "#eab308",
        "corridor": "Samaypur Badli ↔ Millennium City Centre Gurugram",
        "lengthKm": "49.0 km (37 stations)",
        "frequency": "3–5 min peak",
        "firstTrain": "05:30 AM",
        "lastTrain": "11:30 PM",
        "stops": [
          {
            "name": "Samaypur Badli",
            "lat": 28.7479,
            "lng": 77.1423
          },
          {
            "name": "Rohini Sector 18-19",
            "lat": 28.7385,
            "lng": 77.1398
          },
          {
            "name": "Haiderpur Badli Mor",
            "lat": 28.7301,
            "lng": 77.1494
          },
          {
            "name": "Jahangirpuri",
            "lat": 28.7259,
            "lng": 77.1634
          },
          {
            "name": "Adarsh Nagar",
            "lat": 28.7164,
            "lng": 77.1705
          },
          {
            "name": "Azadpur",
            "lat": 28.707,
            "lng": 77.1805,
            "isInterchange": true,
            "interchangeLines": [
              "Pink Line"
            ],
            "platformByTerminal": {
              "Millennium City Centre Gurugram": "Platform 1",
              "Samaypur Badli": "Platform 2"
            }
          },
          {
            "name": "Model Town",
            "lat": 28.7025,
            "lng": 77.1925
          },
          {
            "name": "GTB Nagar",
            "lat": 28.6982,
            "lng": 77.207
          },
          {
            "name": "Vishwavidyalaya",
            "lat": 28.6908,
            "lng": 77.2104
          },
          {
            "name": "Vidhan Sabha",
            "lat": 28.6775,
            "lng": 77.2215
          },
          {
            "name": "Civil Lines",
            "lat": 28.6713,
            "lng": 77.2246
          },
          {
            "name": "Kashmere Gate",
            "lat": 28.6677,
            "lng": 77.2283,
            "isInterchange": true,
            "interchangeLines": [
              "Red Line",
              "Violet Line"
            ],
            "platformByTerminal": {
              "Millennium City Centre Gurugram": "Platform 1",
              "Samaypur Badli": "Platform 2"
            }
          },
          {
            "name": "Chandni Chowk",
            "lat": 28.6579,
            "lng": 77.2301,
            "railStationCode": "DLI"
          },
          {
            "name": "Chawri Bazar",
            "lat": 28.6493,
            "lng": 77.2264
          },
          {
            "name": "New Delhi",
            "lat": 28.6437,
            "lng": 77.2231,
            "isInterchange": true,
            "interchangeLines": [
              "Airport Express (Orange)"
            ],
            "railStationCode": "NDLS",
            "platformByTerminal": {
              "Millennium City Centre Gurugram": "Platform 1",
              "Samaypur Badli": "Platform 2"
            }
          },
          {
            "name": "Rajiv Chowk",
            "lat": 28.6328,
            "lng": 77.2197,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "Millennium City Centre Gurugram": "Platform 1",
              "Samaypur Badli": "Platform 2"
            }
          },
          {
            "name": "Patel Chowk",
            "lat": 28.6219,
            "lng": 77.2132
          },
          {
            "name": "Central Secretariat",
            "lat": 28.6147,
            "lng": 77.2119,
            "isInterchange": true,
            "interchangeLines": [
              "Violet Line"
            ],
            "platformByTerminal": {
              "Millennium City Centre Gurugram": "Platform 1",
              "Samaypur Badli": "Platform 2"
            }
          },
          {
            "name": "Udyog Bhawan",
            "lat": 28.6111,
            "lng": 77.2128
          },
          {
            "name": "Lok Kalyan Marg",
            "lat": 28.5984,
            "lng": 77.2095
          },
          {
            "name": "Jor Bagh",
            "lat": 28.5878,
            "lng": 77.2117
          },
          {
            "name": "Dilli Haat - INA",
            "lat": 28.5746,
            "lng": 77.2096,
            "isInterchange": true,
            "interchangeLines": [
              "Pink Line"
            ],
            "platformByTerminal": {
              "Millennium City Centre Gurugram": "Platform 1",
              "Samaypur Badli": "Platform 2"
            }
          },
          {
            "name": "AIIMS",
            "lat": 28.5689,
            "lng": 77.2077
          },
          {
            "name": "Green Park",
            "lat": 28.5594,
            "lng": 77.2057
          },
          {
            "name": "Hauz Khas",
            "lat": 28.5433,
            "lng": 77.2067,
            "isInterchange": true,
            "interchangeLines": [
              "Magenta Line"
            ],
            "platformByTerminal": {
              "Millennium City Centre Gurugram": "Platform 1",
              "Samaypur Badli": "Platform 2"
            }
          },
          {
            "name": "Malviya Nagar",
            "lat": 28.5298,
            "lng": 77.2093
          },
          {
            "name": "Saket",
            "lat": 28.5208,
            "lng": 77.2045
          },
          {
            "name": "Qutab Minar",
            "lat": 28.5134,
            "lng": 77.1856
          },
          {
            "name": "Chhatarpur",
            "lat": 28.5067,
            "lng": 77.1748
          },
          {
            "name": "Sultanpur",
            "lat": 28.4983,
            "lng": 77.1612
          },
          {
            "name": "Ghitorni",
            "lat": 28.4937,
            "lng": 77.1492
          },
          {
            "name": "Arjan Garh",
            "lat": 28.4808,
            "lng": 77.1258
          },
          {
            "name": "Guru Dronacharya",
            "lat": 28.482,
            "lng": 77.1023
          },
          {
            "name": "Sikanderpur",
            "lat": 28.4818,
            "lng": 77.0924,
            "isInterchange": true,
            "interchangeLines": [
              "Gurugram Rapid Metro"
            ],
            "platformByTerminal": {
              "Millennium City Centre Gurugram": "Platform 1",
              "Samaypur Badli": "Platform 2"
            }
          },
          {
            "name": "MG Road",
            "lat": 28.4795,
            "lng": 77.0805
          },
          {
            "name": "IFFCO Chowk",
            "lat": 28.4741,
            "lng": 77.0713
          },
          {
            "name": "Millennium City Centre Gurugram",
            "lat": 28.4593,
            "lng": 77.0725
          }
        ]
      },
      {
        "id": "del-blue",
        "name": "Blue Line",
        "colorHex": "#2563eb",
        "corridor": "Dwarka Sec 21 ↔ Noida Electronic City",
        "lengthKm": "56.1 km (50 stations)",
        "frequency": "3–5 min peak",
        "firstTrain": "05:30 AM",
        "lastTrain": "11:30 PM",
        "stops": [
          {
            "name": "Dwarka Sector 21",
            "lat": 28.5523,
            "lng": 77.0583,
            "isInterchange": true,
            "interchangeLines": [
              "Airport Express (Orange)"
            ],
            "platformByTerminal": {
              "Dwarka Sector 21": "Platform 1",
              "Noida Electronic City": "Platform 2"
            }
          },
          {
            "name": "Dwarka Sector 8",
            "lat": 28.5658,
            "lng": 77.0672
          },
          {
            "name": "Dwarka Sector 9",
            "lat": 28.5743,
            "lng": 77.0652
          },
          {
            "name": "Dwarka Sector 10",
            "lat": 28.5811,
            "lng": 77.0575
          },
          {
            "name": "Dwarka Sector 11",
            "lat": 28.5865,
            "lng": 77.0496
          },
          {
            "name": "Dwarka Sector 12",
            "lat": 28.5924,
            "lng": 77.0405
          },
          {
            "name": "Dwarka Sector 13",
            "lat": 28.5985,
            "lng": 77.0334
          },
          {
            "name": "Dwarka Sector 14",
            "lat": 28.6022,
            "lng": 77.0258
          },
          {
            "name": "Dwarka",
            "lat": 28.6156,
            "lng": 77.0218,
            "isInterchange": true,
            "interchangeLines": [
              "Grey Line"
            ]
          },
          {
            "name": "Dwarka Mor",
            "lat": 28.6192,
            "lng": 77.0325
          },
          {
            "name": "Nawada",
            "lat": 28.6203,
            "lng": 77.0452
          },
          {
            "name": "Uttam Nagar West",
            "lat": 28.6218,
            "lng": 77.0558
          },
          {
            "name": "Uttam Nagar East",
            "lat": 28.6248,
            "lng": 77.0653
          },
          {
            "name": "Janakpuri West",
            "lat": 28.6295,
            "lng": 77.0777,
            "isInterchange": true,
            "interchangeLines": [
              "Magenta Line"
            ],
            "platformByTerminal": {
              "Noida Electronic City": "Platform 1",
              "Dwarka Sector 21": "Platform 2"
            }
          },
          {
            "name": "Janakpuri East",
            "lat": 28.6328,
            "lng": 77.0879
          },
          {
            "name": "Tilak Nagar",
            "lat": 28.6365,
            "lng": 77.0965
          },
          {
            "name": "Subhash Nagar",
            "lat": 28.6404,
            "lng": 77.1051
          },
          {
            "name": "Tagore Garden",
            "lat": 28.6437,
            "lng": 77.1128
          },
          {
            "name": "Rajouri Garden",
            "lat": 28.6471,
            "lng": 77.1215,
            "isInterchange": true,
            "interchangeLines": [
              "Pink Line"
            ],
            "platformByTerminal": {
              "Noida Electronic City": "Platform 1",
              "Dwarka Sector 21": "Platform 2"
            }
          },
          {
            "name": "Ramesh Nagar",
            "lat": 28.6512,
            "lng": 77.1312
          },
          {
            "name": "Moti Nagar",
            "lat": 28.6578,
            "lng": 77.1422
          },
          {
            "name": "Kirti Nagar",
            "lat": 28.6558,
            "lng": 77.1506,
            "isInterchange": true,
            "interchangeLines": [
              "Green Line Kirti Nagar"
            ],
            "platformByTerminal": {
              "Noida Electronic City": "Platform 1",
              "Dwarka Sector 21": "Platform 2"
            }
          },
          {
            "name": "Shadipur",
            "lat": 28.6516,
            "lng": 77.1583
          },
          {
            "name": "Patel Nagar",
            "lat": 28.6451,
            "lng": 77.1691
          },
          {
            "name": "Rajendra Place",
            "lat": 28.6422,
            "lng": 77.1782
          },
          {
            "name": "Karol Bagh",
            "lat": 28.644,
            "lng": 77.1885
          },
          {
            "name": "Jhandewalan",
            "lat": 28.6442,
            "lng": 77.2001
          },
          {
            "name": "R.K. Ashram Marg",
            "lat": 28.6392,
            "lng": 77.2085
          },
          {
            "name": "Rajiv Chowk",
            "lat": 28.6328,
            "lng": 77.2197,
            "isInterchange": true,
            "interchangeLines": [
              "Yellow Line"
            ],
            "platformByTerminal": {
              "Noida Electronic City": "Platform 3",
              "Dwarka Sector 21": "Platform 4"
            }
          },
          {
            "name": "Barakhamba Road",
            "lat": 28.63,
            "lng": 77.2244
          },
          {
            "name": "Mandi House",
            "lat": 28.6259,
            "lng": 77.2341,
            "isInterchange": true,
            "interchangeLines": [
              "Violet Line"
            ],
            "platformByTerminal": {
              "Noida Electronic City": "Platform 1",
              "Dwarka Sector 21": "Platform 2"
            }
          },
          {
            "name": "Supreme Court (Pragati Maidan)",
            "lat": 28.6231,
            "lng": 77.2426
          },
          {
            "name": "Indraprastha",
            "lat": 28.6203,
            "lng": 77.2498
          },
          {
            "name": "Yamuna Bank",
            "lat": 28.6233,
            "lng": 77.2679,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line (Vaishali)"
            ],
            "platformByTerminal": {
              "Noida Electronic City": "Platform 1",
              "Dwarka Sector 21": "Platform 2"
            }
          },
          {
            "name": "Akshardham",
            "lat": 28.6181,
            "lng": 77.2787
          },
          {
            "name": "Mayur Vihar-1",
            "lat": 28.6048,
            "lng": 77.2892,
            "isInterchange": true,
            "interchangeLines": [
              "Pink Line"
            ],
            "platformByTerminal": {
              "Noida Electronic City": "Platform 1",
              "Dwarka Sector 21": "Platform 2"
            }
          },
          {
            "name": "Mayur Vihar Extension",
            "lat": 28.5944,
            "lng": 77.2946
          },
          {
            "name": "New Ashok Nagar",
            "lat": 28.589,
            "lng": 77.3022
          },
          {
            "name": "Noida Sector 15",
            "lat": 28.5849,
            "lng": 77.3115
          },
          {
            "name": "Noida Sector 16",
            "lat": 28.5786,
            "lng": 77.3175
          },
          {
            "name": "Noida Sector 18",
            "lat": 28.5707,
            "lng": 77.3261
          },
          {
            "name": "Botanical Garden",
            "lat": 28.5641,
            "lng": 77.3342,
            "isInterchange": true,
            "interchangeLines": [
              "Magenta Line"
            ],
            "platformByTerminal": {
              "Noida Electronic City": "Platform 1",
              "Dwarka Sector 21": "Platform 2"
            }
          },
          {
            "name": "Golf Course",
            "lat": 28.5671,
            "lng": 77.3455
          },
          {
            "name": "Noida City Centre",
            "lat": 28.5747,
            "lng": 77.356
          },
          {
            "name": "Noida Sector 34",
            "lat": 28.5802,
            "lng": 77.3635
          },
          {
            "name": "Noida Sector 52",
            "lat": 28.5868,
            "lng": 77.3712,
            "isInterchange": true,
            "interchangeLines": [
              "Noida Aqua Line"
            ],
            "platformByTerminal": {
              "Noida Electronic City": "Platform 1",
              "Dwarka Sector 21": "Platform 2"
            }
          },
          {
            "name": "Noida Sector 61",
            "lat": 28.5977,
            "lng": 77.3724
          },
          {
            "name": "Noida Sector 59",
            "lat": 28.6091,
            "lng": 77.373
          },
          {
            "name": "Noida Sector 62",
            "lat": 28.617,
            "lng": 77.3736
          },
          {
            "name": "Noida Electronic City",
            "lat": 28.6287,
            "lng": 77.3752
          }
        ]
      },
      {
        "id": "del-blue-vaishali",
        "name": "Blue Line (Vaishali Branch)",
        "colorHex": "#0ea5e9",
        "corridor": "Yamuna Bank ↔ Vaishali",
        "lengthKm": "8.7 km (8 stations)",
        "frequency": "5–8 min",
        "firstTrain": "05:45 AM",
        "lastTrain": "11:20 PM",
        "stops": [
          {
            "name": "Yamuna Bank",
            "lat": 28.6233,
            "lng": 77.2679,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "Vaishali": "Platform 3",
              "Yamuna Bank": "Platform 4"
            }
          },
          {
            "name": "Laxmi Nagar",
            "lat": 28.6305,
            "lng": 77.2775
          },
          {
            "name": "Nirman Vihar",
            "lat": 28.6365,
            "lng": 77.2869
          },
          {
            "name": "Preet Vihar",
            "lat": 28.6416,
            "lng": 77.2952
          },
          {
            "name": "Karkarduma",
            "lat": 28.6486,
            "lng": 77.3047,
            "isInterchange": true,
            "interchangeLines": [
              "Pink Line"
            ],
            "platformByTerminal": {
              "Vaishali": "Platform 1",
              "Yamuna Bank": "Platform 2"
            }
          },
          {
            "name": "Anand Vihar",
            "lat": 28.6469,
            "lng": 77.316,
            "isInterchange": true,
            "interchangeLines": [
              "Pink Line",
              "Namo Bharat RRTS"
            ],
            "railStationCode": "ANVT",
            "platformByTerminal": {
              "Vaishali": "Platform 1",
              "Yamuna Bank": "Platform 2"
            }
          },
          {
            "name": "Kaushambi",
            "lat": 28.6455,
            "lng": 77.3243
          },
          {
            "name": "Vaishali",
            "lat": 28.65,
            "lng": 77.3398
          }
        ]
      },
      {
        "id": "del-green",
        "name": "Green Line",
        "colorHex": "#22c55e",
        "corridor": "Inderlok ↔ Brigadier Hoshiar Singh",
        "lengthKm": "29.6 km (22 stations)",
        "frequency": "5–8 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "11:00 PM",
        "stops": [
          {
            "name": "Inderlok",
            "lat": 28.6731,
            "lng": 77.1703,
            "isInterchange": true,
            "interchangeLines": [
              "Red Line"
            ],
            "platformByTerminal": {
              "Brigadier Hoshiar Singh": "Platform 3 / 4"
            }
          },
          {
            "name": "Ashok Park Main",
            "lat": 28.6716,
            "lng": 77.1552,
            "isInterchange": true,
            "interchangeLines": [
              "Green Line Kirti Nagar"
            ],
            "platformByTerminal": {
              "Brigadier Hoshiar Singh": "Platform 1",
              "Inderlok": "Platform 2"
            }
          },
          {
            "name": "Punjabi Bagh",
            "lat": 28.6725,
            "lng": 77.1455
          },
          {
            "name": "Punjabi Bagh West",
            "lat": 28.6718,
            "lng": 77.1362,
            "isInterchange": true,
            "interchangeLines": [
              "Pink Line"
            ],
            "platformByTerminal": {
              "Brigadier Hoshiar Singh": "Platform 3",
              "Inderlok": "Platform 4"
            }
          },
          {
            "name": "Shivaji Park",
            "lat": 28.6749,
            "lng": 77.1292
          },
          {
            "name": "Madipur",
            "lat": 28.6763,
            "lng": 77.1194
          },
          {
            "name": "Paschim Vihar East",
            "lat": 28.6773,
            "lng": 77.1121
          },
          {
            "name": "Paschim Vihar West",
            "lat": 28.6787,
            "lng": 77.1024
          },
          {
            "name": "Peeragarhi",
            "lat": 28.6796,
            "lng": 77.0928
          },
          {
            "name": "Udyog Nagar",
            "lat": 28.6809,
            "lng": 77.0807
          },
          {
            "name": "Maharaja Surajmal Stadium",
            "lat": 28.6819,
            "lng": 77.0717
          },
          {
            "name": "Nangloi",
            "lat": 28.6824,
            "lng": 77.0647
          },
          {
            "name": "Nangloi Railway Station",
            "lat": 28.6822,
            "lng": 77.0562
          },
          {
            "name": "Rajdhani Park",
            "lat": 28.682,
            "lng": 77.0435
          },
          {
            "name": "Mundka",
            "lat": 28.6819,
            "lng": 77.0315
          },
          {
            "name": "Mundka Industrial Area",
            "lat": 28.6806,
            "lng": 77.0179
          },
          {
            "name": "Ghevra",
            "lat": 28.6799,
            "lng": 77.0016
          },
          {
            "name": "Tikri Kalan",
            "lat": 28.6789,
            "lng": 76.9806
          },
          {
            "name": "Tikri Border",
            "lat": 28.6766,
            "lng": 76.9577
          },
          {
            "name": "Pandit Shree Ram Sharma",
            "lat": 28.6772,
            "lng": 76.9421
          },
          {
            "name": "Bahadurgarh City",
            "lat": 28.6834,
            "lng": 76.9298
          },
          {
            "name": "Brigadier Hoshiar Singh",
            "lat": 28.6908,
            "lng": 76.9242
          }
        ]
      },
      {
        "id": "del-green-kirtinagar",
        "name": "Green Line Kirti Nagar",
        "colorHex": "#16a34a",
        "corridor": "Ashok Park Main ↔ Kirti Nagar",
        "lengthKm": "3.3 km (3 stations)",
        "frequency": "6–9 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "11:00 PM",
        "stops": [
          {
            "name": "Ashok Park Main",
            "lat": 28.6716,
            "lng": 77.1552,
            "isInterchange": true,
            "interchangeLines": [
              "Green Line"
            ],
            "platformByTerminal": {
              "Kirti Nagar": "Platform 2",
              "Ashok Park Main": "Platform 1"
            }
          },
          {
            "name": "Satguru Ram Singh Marg",
            "lat": 28.6615,
            "lng": 77.1539
          },
          {
            "name": "Kirti Nagar",
            "lat": 28.6558,
            "lng": 77.1506,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "Ashok Park Main": "Platform 3"
            }
          }
        ]
      },
      {
        "id": "del-violet",
        "name": "Violet Line",
        "colorHex": "#8b5cf6",
        "corridor": "Kashmere Gate ↔ Raja Nahar Singh (Ballabhgarh)",
        "lengthKm": "46.3 km (34 stations)",
        "frequency": "4–6 min peak",
        "firstTrain": "05:45 AM",
        "lastTrain": "11:15 PM",
        "stops": [
          {
            "name": "Kashmere Gate",
            "lat": 28.6677,
            "lng": 77.2283,
            "isInterchange": true,
            "interchangeLines": [
              "Red Line",
              "Yellow Line"
            ],
            "platformByTerminal": {
              "Raja Nahar Singh (Ballabhgarh)": "Platform 5",
              "Kashmere Gate": "Platform 6"
            }
          },
          {
            "name": "Lal Qila",
            "lat": 28.6562,
            "lng": 77.2392
          },
          {
            "name": "Jama Masjid",
            "lat": 28.6508,
            "lng": 77.2375
          },
          {
            "name": "Delhi Gate",
            "lat": 28.6396,
            "lng": 77.2404
          },
          {
            "name": "ITO",
            "lat": 28.6284,
            "lng": 77.2411
          },
          {
            "name": "Mandi House",
            "lat": 28.6259,
            "lng": 77.2341,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "Raja Nahar Singh (Ballabhgarh)": "Platform 3",
              "Kashmere Gate": "Platform 4"
            }
          },
          {
            "name": "Janpath",
            "lat": 28.6214,
            "lng": 77.2198
          },
          {
            "name": "Central Secretariat",
            "lat": 28.6147,
            "lng": 77.2119,
            "isInterchange": true,
            "interchangeLines": [
              "Yellow Line"
            ],
            "platformByTerminal": {
              "Raja Nahar Singh (Ballabhgarh)": "Platform 3",
              "Kashmere Gate": "Platform 4"
            }
          },
          {
            "name": "Khan Market",
            "lat": 28.6001,
            "lng": 77.227
          },
          {
            "name": "JLN Stadium",
            "lat": 28.5839,
            "lng": 77.2335
          },
          {
            "name": "Jangpura",
            "lat": 28.5772,
            "lng": 77.2389
          },
          {
            "name": "Lajpat Nagar",
            "lat": 28.5706,
            "lng": 77.2367,
            "isInterchange": true,
            "interchangeLines": [
              "Pink Line"
            ],
            "platformByTerminal": {
              "Raja Nahar Singh (Ballabhgarh)": "Platform 1",
              "Kashmere Gate": "Platform 2"
            }
          },
          {
            "name": "Moolchand",
            "lat": 28.5641,
            "lng": 77.2344
          },
          {
            "name": "Kailash Colony",
            "lat": 28.5558,
            "lng": 77.2418
          },
          {
            "name": "Nehru Place",
            "lat": 28.5514,
            "lng": 77.2518
          },
          {
            "name": "Kalkaji Mandir",
            "lat": 28.5499,
            "lng": 77.2584,
            "isInterchange": true,
            "interchangeLines": [
              "Magenta Line"
            ],
            "platformByTerminal": {
              "Raja Nahar Singh (Ballabhgarh)": "Platform 1",
              "Kashmere Gate": "Platform 2"
            }
          },
          {
            "name": "Govind Puri",
            "lat": 28.5447,
            "lng": 77.2642
          },
          {
            "name": "Harkesh Nagar Okhla",
            "lat": 28.5427,
            "lng": 77.2756
          },
          {
            "name": "Jasola Apollo",
            "lat": 28.5378,
            "lng": 77.2831
          },
          {
            "name": "Sarita Vihar",
            "lat": 28.5284,
            "lng": 77.2882
          },
          {
            "name": "Mohan Estate",
            "lat": 28.5135,
            "lng": 77.2936
          },
          {
            "name": "Tughlakabad Station",
            "lat": 28.5029,
            "lng": 77.2974,
            "railStationCode": "TKD"
          },
          {
            "name": "Badarpur Border",
            "lat": 28.4933,
            "lng": 77.3031
          },
          {
            "name": "Sarai",
            "lat": 28.4836,
            "lng": 77.306
          },
          {
            "name": "NHPC Chowk",
            "lat": 28.4577,
            "lng": 77.3074
          },
          {
            "name": "Mewla Maharajpur",
            "lat": 28.4449,
            "lng": 77.3116
          },
          {
            "name": "Sector 28 Faridabad",
            "lat": 28.434,
            "lng": 77.315
          },
          {
            "name": "Badkal Mor",
            "lat": 28.4237,
            "lng": 77.3182
          },
          {
            "name": "Old Faridabad",
            "lat": 28.4111,
            "lng": 77.3197,
            "railStationCode": "FDN"
          },
          {
            "name": "Neelam Chowk Ajronda",
            "lat": 28.3995,
            "lng": 77.3188
          },
          {
            "name": "Bata Chowk",
            "lat": 28.3872,
            "lng": 77.3175
          },
          {
            "name": "Escorts Mujesar",
            "lat": 28.3748,
            "lng": 77.3175
          },
          {
            "name": "Sant Surdas (Sihi)",
            "lat": 28.3568,
            "lng": 77.3182
          },
          {
            "name": "Raja Nahar Singh (Ballabhgarh)",
            "lat": 28.3414,
            "lng": 77.319
          }
        ]
      },
      {
        "id": "del-pink",
        "name": "Pink Line",
        "colorHex": "#ec4899",
        "corridor": "Majlis Park ↔ Shiv Vihar",
        "lengthKm": "59.2 km (38 stations)",
        "frequency": "4–7 min",
        "firstTrain": "05:45 AM",
        "lastTrain": "11:15 PM",
        "stops": [
          {
            "name": "Majlis Park",
            "lat": 28.7245,
            "lng": 77.1812
          },
          {
            "name": "Azadpur",
            "lat": 28.707,
            "lng": 77.1805,
            "isInterchange": true,
            "interchangeLines": [
              "Yellow Line"
            ],
            "platformByTerminal": {
              "Shiv Vihar": "Platform 3",
              "Majlis Park": "Platform 4"
            }
          },
          {
            "name": "Shalimar Bagh",
            "lat": 28.7018,
            "lng": 77.1681
          },
          {
            "name": "Netaji Subhash Place",
            "lat": 28.6925,
            "lng": 77.1521,
            "isInterchange": true,
            "interchangeLines": [
              "Red Line"
            ]
          },
          {
            "name": "Shakurpur",
            "lat": 28.6851,
            "lng": 77.1452
          },
          {
            "name": "Punjabi Bagh West",
            "lat": 28.6718,
            "lng": 77.1362,
            "isInterchange": true,
            "interchangeLines": [
              "Green Line"
            ],
            "platformByTerminal": {
              "Shiv Vihar": "Platform 1",
              "Majlis Park": "Platform 2"
            }
          },
          {
            "name": "ESI Basaidarapur",
            "lat": 28.6592,
            "lng": 77.1301
          },
          {
            "name": "Rajouri Garden",
            "lat": 28.6471,
            "lng": 77.1215,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "Shiv Vihar": "Platform 3",
              "Majlis Park": "Platform 4"
            }
          },
          {
            "name": "Mayapuri",
            "lat": 28.6342,
            "lng": 77.1261
          },
          {
            "name": "Naraina Vihar",
            "lat": 28.621,
            "lng": 77.1362
          },
          {
            "name": "Delhi Cantt",
            "lat": 28.5982,
            "lng": 77.1405
          },
          {
            "name": "Durgabai Deshmukh South Campus",
            "lat": 28.5875,
            "lng": 77.1632,
            "isInterchange": true,
            "interchangeLines": [
              "Airport Express (Walkway Dhaula Kuan)"
            ]
          },
          {
            "name": "Sir M. Vishweshwaraiah Moti Bagh",
            "lat": 28.5785,
            "lng": 77.1757
          },
          {
            "name": "Bhikaji Cama Place",
            "lat": 28.5702,
            "lng": 77.1879
          },
          {
            "name": "Sarojini Nagar",
            "lat": 28.5742,
            "lng": 77.1965
          },
          {
            "name": "Dilli Haat - INA",
            "lat": 28.5746,
            "lng": 77.2096,
            "isInterchange": true,
            "interchangeLines": [
              "Yellow Line"
            ]
          },
          {
            "name": "South Extension",
            "lat": 28.5686,
            "lng": 77.2208
          },
          {
            "name": "Lajpat Nagar",
            "lat": 28.5706,
            "lng": 77.2367,
            "isInterchange": true,
            "interchangeLines": [
              "Violet Line"
            ],
            "platformByTerminal": {
              "Shiv Vihar": "Platform 3",
              "Majlis Park": "Platform 4"
            }
          },
          {
            "name": "Vinobapuri",
            "lat": 28.5662,
            "lng": 77.2494
          },
          {
            "name": "Ashram",
            "lat": 28.5731,
            "lng": 77.2595
          },
          {
            "name": "Sarai Kale Khan - Nizamuddin",
            "lat": 28.5889,
            "lng": 77.2552,
            "railStationCode": "NZM"
          },
          {
            "name": "Mayur Vihar-1",
            "lat": 28.6048,
            "lng": 77.2892,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "Shiv Vihar": "Platform 3",
              "Majlis Park": "Platform 4"
            }
          },
          {
            "name": "Mayur Vihar Pocket 1",
            "lat": 28.6066,
            "lng": 77.2963
          },
          {
            "name": "Trilokpuri Sanjay Lake",
            "lat": 28.6135,
            "lng": 77.3087
          },
          {
            "name": "East Vinod Nagar - Mayur Vihar II",
            "lat": 28.6201,
            "lng": 77.3056
          },
          {
            "name": "Mandawali - West Vinod Nagar",
            "lat": 28.6249,
            "lng": 77.3042
          },
          {
            "name": "IP Extension",
            "lat": 28.6316,
            "lng": 77.3109
          },
          {
            "name": "Anand Vihar",
            "lat": 28.6469,
            "lng": 77.316,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line (Vaishali Branch)"
            ],
            "railStationCode": "ANVT",
            "platformByTerminal": {
              "Shiv Vihar": "Platform 3",
              "Majlis Park": "Platform 4"
            }
          },
          {
            "name": "Karkarduma",
            "lat": 28.6486,
            "lng": 77.3047,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line (Vaishali Branch)"
            ],
            "platformByTerminal": {
              "Shiv Vihar": "Platform 3",
              "Majlis Park": "Platform 4"
            }
          },
          {
            "name": "Karkarduma Court",
            "lat": 28.6534,
            "lng": 77.2974
          },
          {
            "name": "Krishna Nagar",
            "lat": 28.6578,
            "lng": 77.2903
          },
          {
            "name": "East Azad Nagar",
            "lat": 28.665,
            "lng": 77.2846
          },
          {
            "name": "Welcome",
            "lat": 28.6718,
            "lng": 77.2711,
            "isInterchange": true,
            "interchangeLines": [
              "Red Line"
            ],
            "platformByTerminal": {
              "Shiv Vihar": "Platform 3",
              "Majlis Park": "Platform 4"
            }
          },
          {
            "name": "Jaffrabad",
            "lat": 28.6829,
            "lng": 77.2751
          },
          {
            "name": "Maujpur - Babarpur",
            "lat": 28.6921,
            "lng": 77.2809
          },
          {
            "name": "Gokulpuri",
            "lat": 28.703,
            "lng": 77.2863
          },
          {
            "name": "Johri Enclave",
            "lat": 28.7133,
            "lng": 77.2902
          },
          {
            "name": "Shiv Vihar",
            "lat": 28.7219,
            "lng": 77.2896
          }
        ]
      },
      {
        "id": "del-magenta",
        "name": "Magenta Line",
        "colorHex": "#c026d3",
        "corridor": "Krishna Park Extension ↔ Botanical Garden",
        "lengthKm": "38.2 km (26 stations)",
        "frequency": "4–6 min",
        "firstTrain": "05:45 AM",
        "lastTrain": "11:20 PM",
        "stops": [
          {
            "name": "Krishna Park Extension",
            "lat": 28.6391,
            "lng": 77.0862
          },
          {
            "name": "Janakpuri West",
            "lat": 28.6295,
            "lng": 77.0777,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "Botanical Garden": "Platform 3",
              "Krishna Park Extension": "Platform 4"
            }
          },
          {
            "name": "Dabri Mor - Janakpuri South",
            "lat": 28.6152,
            "lng": 77.0831
          },
          {
            "name": "Dashrathpuri",
            "lat": 28.6035,
            "lng": 77.0842
          },
          {
            "name": "Palam",
            "lat": 28.5921,
            "lng": 77.0851
          },
          {
            "name": "Sadar Bazaar Cantonment",
            "lat": 28.5815,
            "lng": 77.0932
          },
          {
            "name": "Terminal 1-IGI Airport",
            "lat": 28.5678,
            "lng": 77.1085
          },
          {
            "name": "Shankar Vihar",
            "lat": 28.5582,
            "lng": 77.1352
          },
          {
            "name": "Vasant Vihar",
            "lat": 28.5551,
            "lng": 77.1582
          },
          {
            "name": "Munirka",
            "lat": 28.5562,
            "lng": 77.1721
          },
          {
            "name": "R.K. Puram",
            "lat": 28.5551,
            "lng": 77.1852
          },
          {
            "name": "IIT Delhi",
            "lat": 28.5478,
            "lng": 77.1951
          },
          {
            "name": "Hauz Khas",
            "lat": 28.5433,
            "lng": 77.2067,
            "isInterchange": true,
            "interchangeLines": [
              "Yellow Line"
            ],
            "platformByTerminal": {
              "Botanical Garden": "Platform 3",
              "Krishna Park Extension": "Platform 4"
            }
          },
          {
            "name": "Panchsheel Park",
            "lat": 28.5452,
            "lng": 77.2215
          },
          {
            "name": "Chirag Delhi",
            "lat": 28.5471,
            "lng": 77.2382
          },
          {
            "name": "Greater Kailash",
            "lat": 28.5482,
            "lng": 77.2441
          },
          {
            "name": "Nehru Enclave",
            "lat": 28.5501,
            "lng": 77.2525
          },
          {
            "name": "Kalkaji Mandir",
            "lat": 28.5499,
            "lng": 77.2584,
            "isInterchange": true,
            "interchangeLines": [
              "Violet Line"
            ],
            "platformByTerminal": {
              "Botanical Garden": "Platform 3",
              "Krishna Park Extension": "Platform 4"
            }
          },
          {
            "name": "Okhla NSIC",
            "lat": 28.5549,
            "lng": 77.2632
          },
          {
            "name": "Sukhdev Vihar",
            "lat": 28.5582,
            "lng": 77.2762
          },
          {
            "name": "Jamia Millia Islamia",
            "lat": 28.5615,
            "lng": 77.2831
          },
          {
            "name": "Okhla Vihar",
            "lat": 28.5598,
            "lng": 77.2912
          },
          {
            "name": "Jasola Vihar Shaheen Bagh",
            "lat": 28.5552,
            "lng": 77.2995
          },
          {
            "name": "Kalindi Kunj",
            "lat": 28.5491,
            "lng": 77.3082
          },
          {
            "name": "Okhla Bird Sanctuary",
            "lat": 28.5565,
            "lng": 77.3235
          },
          {
            "name": "Botanical Garden",
            "lat": 28.5641,
            "lng": 77.3342,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "Botanical Garden": "Platform 3",
              "Krishna Park Extension": "Platform 4"
            }
          }
        ]
      },
      {
        "id": "del-airport",
        "name": "Airport Express (Orange)",
        "colorHex": "#f97316",
        "corridor": "New Delhi ↔ Yashobhoomi Dwarka Sec 25",
        "lengthKm": "24.9 km (7 stations)",
        "frequency": "10 min",
        "firstTrain": "04:45 AM",
        "lastTrain": "11:30 PM",
        "stops": [
          {
            "name": "New Delhi",
            "lat": 28.6437,
            "lng": 77.2231,
            "isInterchange": true,
            "interchangeLines": [
              "Yellow Line"
            ],
            "railStationCode": "NDLS",
            "platformByTerminal": {
              "Yashobhoomi Dwarka Sector 25": "Platform 1"
            }
          },
          {
            "name": "Shivaji Stadium",
            "lat": 28.629,
            "lng": 77.2119
          },
          {
            "name": "Dhaula Kuan",
            "lat": 28.5919,
            "lng": 77.1616,
            "isInterchange": true,
            "interchangeLines": [
              "Pink Line"
            ],
            "platformByTerminal": {
              "Yashobhoomi Dwarka Sector 25": "Platform 1",
              "New Delhi": "Platform 2"
            }
          },
          {
            "name": "Delhi Aerocity",
            "lat": 28.5488,
            "lng": 77.121
          },
          {
            "name": "IGI Airport T3",
            "lat": 28.5567,
            "lng": 77.0867
          },
          {
            "name": "Dwarka Sector 21",
            "lat": 28.5523,
            "lng": 77.0583,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "New Delhi": "Platform 3",
              "Yashobhoomi Dwarka Sector 25": "Platform 4"
            }
          },
          {
            "name": "Yashobhoomi Dwarka Sector 25",
            "lat": 28.5446,
            "lng": 77.0528
          }
        ]
      },
      {
        "id": "del-grey",
        "name": "Grey Line",
        "colorHex": "#94a3b8",
        "corridor": "Dwarka ↔ Dhansa Bus Stand",
        "lengthKm": "5.2 km (4 stations)",
        "frequency": "10–12 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "11:00 PM",
        "stops": [
          {
            "name": "Dwarka",
            "lat": 28.6156,
            "lng": 77.0218,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "Dhansa Bus Stand": "Platform 5",
              "Dwarka": "Platform 4"
            }
          },
          {
            "name": "Nangli",
            "lat": 28.6152,
            "lng": 77.0085
          },
          {
            "name": "Najafgarh",
            "lat": 28.6112,
            "lng": 76.9895
          },
          {
            "name": "Dhansa Bus Stand",
            "lat": 28.6132,
            "lng": 76.9795
          }
        ]
      },
      {
        "id": "del-rapid-ggn",
        "name": "Gurugram Rapid Metro",
        "colorHex": "#38bdf8",
        "corridor": "Sikanderpur ↔ Cyber City ↔ Sector 55-56",
        "lengthKm": "11.7 km (11 stations)",
        "frequency": "5–8 min",
        "firstTrain": "06:05 AM",
        "lastTrain": "10:30 PM",
        "stops": [
          {
            "name": "Sikanderpur",
            "lat": 28.4818,
            "lng": 77.0924,
            "isInterchange": true,
            "interchangeLines": [
              "Yellow Line"
            ],
            "platformByTerminal": {
              "Sector 55-56": "Platform 1",
              "Sikanderpur": "Platform 2"
            }
          },
          {
            "name": "DLF Phase 2",
            "lat": 28.4902,
            "lng": 77.0911
          },
          {
            "name": "Belvedere Towers",
            "lat": 28.4947,
            "lng": 77.0864
          },
          {
            "name": "Cyber City",
            "lat": 28.4952,
            "lng": 77.0886
          },
          {
            "name": "Moulsari Avenue",
            "lat": 28.4975,
            "lng": 77.0963
          },
          {
            "name": "DLF Phase 3",
            "lat": 28.4956,
            "lng": 77.1039
          },
          {
            "name": "DLF Phase 1",
            "lat": 28.4735,
            "lng": 77.1009
          },
          {
            "name": "Sector 42-43",
            "lat": 28.4593,
            "lng": 77.1026
          },
          {
            "name": "Sector 53-54",
            "lat": 28.4452,
            "lng": 77.1068
          },
          {
            "name": "Sector 54 Chowk",
            "lat": 28.4385,
            "lng": 77.1147
          },
          {
            "name": "Sector 55-56",
            "lat": 28.4312,
            "lng": 77.1219
          }
        ]
      },
      {
        "id": "del-noida-aqua",
        "name": "Noida Aqua Line",
        "colorHex": "#06b6d4",
        "corridor": "Noida Sec 52/51 ↔ Greater Noida Depot",
        "lengthKm": "29.7 km (21 stations)",
        "frequency": "8–10 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "10:45 PM",
        "stops": [
          {
            "name": "Noida Sector 52",
            "lat": 28.5868,
            "lng": 77.3712,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "Depot Station": "Platform 2 (via Noida Sec 51 skywalk)",
              "Noida Sector 52": "Platform 1 (via Noida Sec 51 skywalk)"
            }
          },
          {
            "name": "Noida Sector 50",
            "lat": 28.5774,
            "lng": 77.3683
          },
          {
            "name": "Noida Sector 76",
            "lat": 28.5679,
            "lng": 77.3829
          },
          {
            "name": "Noida Sector 101",
            "lat": 28.5583,
            "lng": 77.3891
          },
          {
            "name": "Noida Sector 81",
            "lat": 28.5492,
            "lng": 77.3948
          },
          {
            "name": "NSEZ",
            "lat": 28.5413,
            "lng": 77.3995
          },
          {
            "name": "Noida Sector 83",
            "lat": 28.5321,
            "lng": 77.4042
          },
          {
            "name": "Noida Sector 137",
            "lat": 28.5143,
            "lng": 77.4021
          },
          {
            "name": "Noida Sector 142",
            "lat": 28.5021,
            "lng": 77.4095
          },
          {
            "name": "Noida Sector 143",
            "lat": 28.4925,
            "lng": 77.4172
          },
          {
            "name": "Noida Sector 144",
            "lat": 28.4831,
            "lng": 77.4248
          },
          {
            "name": "Noida Sector 145",
            "lat": 28.4739,
            "lng": 77.4321
          },
          {
            "name": "Noida Sector 146",
            "lat": 28.4651,
            "lng": 77.441
          },
          {
            "name": "Noida Sector 147",
            "lat": 28.4559,
            "lng": 77.4485
          },
          {
            "name": "Noida Sector 148",
            "lat": 28.4468,
            "lng": 77.4552
          },
          {
            "name": "Knowledge Park II",
            "lat": 28.4642,
            "lng": 77.4954
          },
          {
            "name": "Pari Chowk",
            "lat": 28.4682,
            "lng": 77.5132
          },
          {
            "name": "Alpha 1",
            "lat": 28.4776,
            "lng": 77.5253
          },
          {
            "name": "Delta 1",
            "lat": 28.4889,
            "lng": 77.5284
          },
          {
            "name": "GNIDA Office",
            "lat": 28.4975,
            "lng": 77.5312
          },
          {
            "name": "Depot Station",
            "lat": 28.5061,
            "lng": 77.5369
          }
        ]
      }
    ]
  },
  {
    "id": "mumbai",
    "city": "Mumbai & Navi Mumbai",
    "state": "Maharashtra",
    "operator": "MMRDA • Mumbai Metro One • MMRC (Aqua) • CIDCO Navi Mumbai",
    "fareRange": "₹10 – ₹80",
    "ticketApps": "Mumbai 1 NCMC • Chalo • WhatsApp • Paytm",
    "suburbanHint": "Seamless interchanges with Western & Central Local trains at Andheri, Ghatkopar, Dadar & CSMT",
    "railHubCode": "CSMT",
    "centerLat": 19.076,
    "centerLng": 72.8777,
    "lines": [
      {
        "id": "bom-line1",
        "name": "Line 1 (Blue)",
        "colorHex": "#2563eb",
        "corridor": "Versova ↔ Ghatkopar",
        "lengthKm": "11.4 km (12 stations)",
        "frequency": "3.5–5 min peak",
        "firstTrain": "05:30 AM",
        "lastTrain": "11:40 PM",
        "stops": [
          {
            "name": "Versova",
            "lat": 19.1306,
            "lng": 72.8228
          },
          {
            "name": "DN Nagar",
            "lat": 19.129,
            "lng": 72.8318,
            "isInterchange": true,
            "interchangeLines": [
              "Line 2A (Yellow)"
            ],
            "platformByTerminal": {
              "Ghatkopar": "Platform 1",
              "Versova": "Platform 2"
            }
          },
          {
            "name": "Azad Nagar",
            "lat": 19.126,
            "lng": 72.8358
          },
          {
            "name": "Andheri",
            "lat": 19.1197,
            "lng": 72.8464,
            "railStationCode": "ADH"
          },
          {
            "name": "WEH (Gundavali)",
            "lat": 19.1171,
            "lng": 72.8524,
            "isInterchange": true,
            "interchangeLines": [
              "Line 7 (Red)"
            ],
            "platformByTerminal": {
              "Ghatkopar": "Platform 1",
              "Versova": "Platform 2"
            }
          },
          {
            "name": "Chakala (J.B. Nagar)",
            "lat": 19.1132,
            "lng": 72.8631
          },
          {
            "name": "Airport Road",
            "lat": 19.1118,
            "lng": 72.8722
          },
          {
            "name": "Marol Naka",
            "lat": 19.1105,
            "lng": 72.8808,
            "isInterchange": true,
            "interchangeLines": [
              "Line 3 (Aqua Underground)"
            ],
            "platformByTerminal": {
              "Ghatkopar": "Platform 1",
              "Versova": "Platform 2"
            }
          },
          {
            "name": "Saki Naka",
            "lat": 19.1022,
            "lng": 72.8875
          },
          {
            "name": "Asalpha",
            "lat": 19.0964,
            "lng": 72.8931
          },
          {
            "name": "Jagruti Nagar",
            "lat": 19.0911,
            "lng": 72.8981
          },
          {
            "name": "Ghatkopar",
            "lat": 19.0856,
            "lng": 72.9075,
            "railStationCode": "GC"
          }
        ]
      },
      {
        "id": "bom-line2a",
        "name": "Line 2A (Yellow)",
        "colorHex": "#eab308",
        "corridor": "Dahisar East ↔ DN Nagar (Andheri West)",
        "lengthKm": "18.6 km (17 stations)",
        "frequency": "6–8 min",
        "firstTrain": "05:55 AM",
        "lastTrain": "10:30 PM",
        "stops": [
          {
            "name": "Dahisar East",
            "lat": 19.2505,
            "lng": 72.859,
            "isInterchange": true,
            "interchangeLines": [
              "Line 7 (Red)"
            ]
          },
          {
            "name": "Anand Nagar",
            "lat": 19.244,
            "lng": 72.8575
          },
          {
            "name": "Kandarpada",
            "lat": 19.2372,
            "lng": 72.8525
          },
          {
            "name": "Mandapeshwar (IC Colony)",
            "lat": 19.2305,
            "lng": 72.8491
          },
          {
            "name": "Eksar",
            "lat": 19.2241,
            "lng": 72.8465
          },
          {
            "name": "Borivali West",
            "lat": 19.2158,
            "lng": 72.843,
            "railStationCode": "BVI"
          },
          {
            "name": "Shimpoli",
            "lat": 19.2082,
            "lng": 72.8405
          },
          {
            "name": "Kandivali West",
            "lat": 19.2001,
            "lng": 72.8378
          },
          {
            "name": "Dahanukarwadi",
            "lat": 19.1915,
            "lng": 72.836
          },
          {
            "name": "Valnai - Meeth Chowky",
            "lat": 19.183,
            "lng": 72.8351
          },
          {
            "name": "Malad West",
            "lat": 19.1751,
            "lng": 72.834
          },
          {
            "name": "Lower Malad",
            "lat": 19.1662,
            "lng": 72.8332
          },
          {
            "name": "Bangur Nagar",
            "lat": 19.1578,
            "lng": 72.8322
          },
          {
            "name": "Goregaon West",
            "lat": 19.1501,
            "lng": 72.8315
          },
          {
            "name": "Oshiwara",
            "lat": 19.1415,
            "lng": 72.8305
          },
          {
            "name": "Lower Oshiwara",
            "lat": 19.135,
            "lng": 72.831
          },
          {
            "name": "DN Nagar",
            "lat": 19.129,
            "lng": 72.8318,
            "isInterchange": true,
            "interchangeLines": [
              "Line 1 (Blue)"
            ],
            "platformByTerminal": {
              "Dahisar East": "Platform 1",
              "DN Nagar": "Platform 2"
            }
          }
        ]
      },
      {
        "id": "bom-line7",
        "name": "Line 7 (Red)",
        "colorHex": "#ef4444",
        "corridor": "Dahisar East ↔ WEH (Gundavali)",
        "lengthKm": "16.5 km (14 stations)",
        "frequency": "6–8 min",
        "firstTrain": "05:55 AM",
        "lastTrain": "10:30 PM",
        "stops": [
          {
            "name": "Dahisar East",
            "lat": 19.2505,
            "lng": 72.859,
            "isInterchange": true,
            "interchangeLines": [
              "Line 2A (Yellow)"
            ]
          },
          {
            "name": "Ovaripada",
            "lat": 19.2389,
            "lng": 72.8643
          },
          {
            "name": "Rashtriya Udyan",
            "lat": 19.228,
            "lng": 72.868
          },
          {
            "name": "Devipada",
            "lat": 19.219,
            "lng": 72.871
          },
          {
            "name": "Magathane",
            "lat": 19.2105,
            "lng": 72.8732
          },
          {
            "name": "Poisar",
            "lat": 19.2015,
            "lng": 72.8755
          },
          {
            "name": "Akurli",
            "lat": 19.193,
            "lng": 72.8778
          },
          {
            "name": "Kurar",
            "lat": 19.1842,
            "lng": 72.8795
          },
          {
            "name": "Dindoshi",
            "lat": 19.1755,
            "lng": 72.8732
          },
          {
            "name": "Aarey",
            "lat": 19.167,
            "lng": 72.869
          },
          {
            "name": "Goregaon East",
            "lat": 19.153,
            "lng": 72.857
          },
          {
            "name": "Jogeshwari East",
            "lat": 19.138,
            "lng": 72.8535
          },
          {
            "name": "Mogra",
            "lat": 19.1285,
            "lng": 72.852
          },
          {
            "name": "WEH (Gundavali)",
            "lat": 19.1171,
            "lng": 72.8524,
            "isInterchange": true,
            "interchangeLines": [
              "Line 1 (Blue)"
            ],
            "platformByTerminal": {
              "WEH (Gundavali)": "Platform 1",
              "Dahisar East": "Platform 2"
            }
          }
        ]
      },
      {
        "id": "bom-line3",
        "name": "Line 3 (Aqua Underground)",
        "colorHex": "#06b6d4",
        "corridor": "Aarey JVLR ↔ BKC ↔ Cuffe Parade",
        "lengthKm": "33.5 km (27 stations)",
        "frequency": "6–8 min",
        "firstTrain": "06:30 AM",
        "lastTrain": "10:30 PM",
        "stops": [
          {
            "name": "Aarey JVLR",
            "lat": 19.138,
            "lng": 72.879
          },
          {
            "name": "SEEPZ",
            "lat": 19.126,
            "lng": 72.876
          },
          {
            "name": "MIDC - Andheri",
            "lat": 19.118,
            "lng": 72.8735
          },
          {
            "name": "Marol Naka",
            "lat": 19.1105,
            "lng": 72.8808,
            "isInterchange": true,
            "interchangeLines": [
              "Line 1 (Blue)"
            ],
            "platformByTerminal": {
              "Cuffe Parade": "Platform 1",
              "Aarey JVLR": "Platform 2"
            }
          },
          {
            "name": "CSMIA T2",
            "lat": 19.0991,
            "lng": 72.8742
          },
          {
            "name": "Sahar Road",
            "lat": 19.0965,
            "lng": 72.8665
          },
          {
            "name": "CSMIA T1",
            "lat": 19.0925,
            "lng": 72.8565
          },
          {
            "name": "Santacruz Metro",
            "lat": 19.0825,
            "lng": 72.8485
          },
          {
            "name": "Bandra Colony",
            "lat": 19.0705,
            "lng": 72.8525
          },
          {
            "name": "Bandra Kurla Complex (BKC)",
            "lat": 19.064,
            "lng": 72.864
          },
          {
            "name": "Dharavi",
            "lat": 19.0445,
            "lng": 72.8545
          },
          {
            "name": "Shitala Devi Temple",
            "lat": 19.0345,
            "lng": 72.8435
          },
          {
            "name": "Dadar Metro",
            "lat": 19.0195,
            "lng": 72.843,
            "railStationCode": "DR"
          },
          {
            "name": "Siddhivinayak",
            "lat": 19.0135,
            "lng": 72.829
          },
          {
            "name": "Worli",
            "lat": 19.0065,
            "lng": 72.819
          },
          {
            "name": "Acharya Atre Chowk",
            "lat": 18.9955,
            "lng": 72.8195
          },
          {
            "name": "Science Centre",
            "lat": 18.9885,
            "lng": 72.8215
          },
          {
            "name": "Mahalaxmi Metro",
            "lat": 18.9825,
            "lng": 72.8235
          },
          {
            "name": "Mumbai Central Metro",
            "lat": 18.9695,
            "lng": 72.8205,
            "railStationCode": "MMCT"
          },
          {
            "name": "Grant Road Metro",
            "lat": 18.9605,
            "lng": 72.816
          },
          {
            "name": "Girgaon",
            "lat": 18.9525,
            "lng": 72.8155
          },
          {
            "name": "Kalbadevi",
            "lat": 18.9475,
            "lng": 72.827
          },
          {
            "name": "CSMT Metro",
            "lat": 18.941,
            "lng": 72.8355,
            "railStationCode": "CSMT"
          },
          {
            "name": "Hutatma Chowk",
            "lat": 18.9325,
            "lng": 72.8335
          },
          {
            "name": "Churchgate Metro",
            "lat": 18.928,
            "lng": 72.8285
          },
          {
            "name": "Vidhan Bhavan",
            "lat": 18.9225,
            "lng": 72.8245
          },
          {
            "name": "Cuffe Parade",
            "lat": 18.9135,
            "lng": 72.8225
          }
        ]
      },
      {
        "id": "bom-navi",
        "name": "Navi Mumbai Line 1",
        "colorHex": "#10b981",
        "corridor": "CBD Belapur ↔ Pendhar",
        "lengthKm": "11.1 km (11 stations)",
        "frequency": "10–15 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "10:00 PM",
        "stops": [
          {
            "name": "CBD Belapur",
            "lat": 19.019,
            "lng": 73.039,
            "railStationCode": "BEPR"
          },
          {
            "name": "RBI Colony (Sector 7)",
            "lat": 19.0265,
            "lng": 73.0475
          },
          {
            "name": "Belpada",
            "lat": 19.0335,
            "lng": 73.0545
          },
          {
            "name": "Utsav Chowk",
            "lat": 19.0395,
            "lng": 73.0595
          },
          {
            "name": "Kendriya Vihar",
            "lat": 19.0445,
            "lng": 73.063
          },
          {
            "name": "Kharghar Village",
            "lat": 19.049,
            "lng": 73.0665
          },
          {
            "name": "Central Park",
            "lat": 19.056,
            "lng": 73.0715
          },
          {
            "name": "Pethpada",
            "lat": 19.0645,
            "lng": 73.0764
          },
          {
            "name": "Amandoot",
            "lat": 19.0735,
            "lng": 73.0815
          },
          {
            "name": "Pethali - Taloja",
            "lat": 19.0805,
            "lng": 73.0855
          },
          {
            "name": "Pendhar",
            "lat": 19.0885,
            "lng": 73.0897
          }
        ]
      }
    ]
  },
  {
    "id": "bengaluru",
    "city": "Bengaluru",
    "state": "Karnataka",
    "operator": "BMRCL (Namma Metro)",
    "fareRange": "₹10 – ₹60",
    "ticketApps": "Namma Metro App • WhatsApp • Paytm • NCMC",
    "suburbanHint": "Direct rail links at Majestic (KSR Bengaluru), Yesvantpur, Krishnarajapuram & Cantonment",
    "railHubCode": "SBC",
    "centerLat": 12.976,
    "centerLng": 77.594,
    "lines": [
      {
        "id": "blr-purple",
        "name": "Purple Line",
        "colorHex": "#a855f7",
        "corridor": "Whitefield (Kadugodi) ↔ Challaghatta",
        "lengthKm": "43.5 km (37 stations)",
        "frequency": "4–6 min peak",
        "firstTrain": "05:00 AM",
        "lastTrain": "11:00 PM",
        "stops": [
          {
            "name": "Whitefield (Kadugodi)",
            "lat": 12.9956,
            "lng": 77.7576,
            "railStationCode": "WFD"
          },
          {
            "name": "Hopefarm Channasandra",
            "lat": 12.9894,
            "lng": 77.7522
          },
          {
            "name": "Kadugodi Tree Park",
            "lat": 12.9856,
            "lng": 77.7469
          },
          {
            "name": "Pattandur Agrahara",
            "lat": 12.9851,
            "lng": 77.738
          },
          {
            "name": "Sri Sathya Sai Hospital",
            "lat": 12.9806,
            "lng": 77.7281
          },
          {
            "name": "Nallurhalli",
            "lat": 12.9742,
            "lng": 77.7235
          },
          {
            "name": "Kundalahalli",
            "lat": 12.9778,
            "lng": 77.716
          },
          {
            "name": "Seetharampalya",
            "lat": 12.9837,
            "lng": 77.7088
          },
          {
            "name": "Hoodi",
            "lat": 12.9892,
            "lng": 77.702
          },
          {
            "name": "Garudacharpalya",
            "lat": 12.991,
            "lng": 77.6912
          },
          {
            "name": "Singayyanapalya",
            "lat": 12.9958,
            "lng": 77.6821
          },
          {
            "name": "KR Pura",
            "lat": 13.0002,
            "lng": 77.6752,
            "railStationCode": "KJM"
          },
          {
            "name": "Benniganahalli",
            "lat": 12.9964,
            "lng": 77.663
          },
          {
            "name": "Baiyappanahalli",
            "lat": 12.9913,
            "lng": 77.6518,
            "railStationCode": "BYPL"
          },
          {
            "name": "Swami Vivekananda Road",
            "lat": 12.9851,
            "lng": 77.6435
          },
          {
            "name": "Indiranagar",
            "lat": 12.9783,
            "lng": 77.6384
          },
          {
            "name": "Halasuru",
            "lat": 12.9765,
            "lng": 77.6261
          },
          {
            "name": "Trinity",
            "lat": 12.9734,
            "lng": 77.6168
          },
          {
            "name": "MG Road",
            "lat": 12.9756,
            "lng": 77.6066
          },
          {
            "name": "Cubbon Park",
            "lat": 12.9782,
            "lng": 77.5967
          },
          {
            "name": "Vidhana Soudha",
            "lat": 12.9794,
            "lng": 77.5898
          },
          {
            "name": "Sir M. Visvesvaraya (Central College)",
            "lat": 12.9767,
            "lng": 77.5814
          },
          {
            "name": "Nadaprabhu Kempegowda (Majestic)",
            "lat": 12.9757,
            "lng": 77.5728,
            "isInterchange": true,
            "interchangeLines": [
              "Green Line"
            ],
            "railStationCode": "SBC",
            "platformByTerminal": {
              "Whitefield (Kadugodi)": "Platform 1",
              "Challaghatta": "Platform 2"
            }
          },
          {
            "name": "City Railway Station",
            "lat": 12.9752,
            "lng": 77.5658
          },
          {
            "name": "Magadi Road",
            "lat": 12.9754,
            "lng": 77.5554
          },
          {
            "name": "Hosahalli",
            "lat": 12.9732,
            "lng": 77.5451
          },
          {
            "name": "Vijayanagar",
            "lat": 12.9709,
            "lng": 77.5374
          },
          {
            "name": "Attiguppe",
            "lat": 12.9615,
            "lng": 77.5334
          },
          {
            "name": "Deepanjali Nagar",
            "lat": 12.9522,
            "lng": 77.5369
          },
          {
            "name": "Mysuru Road",
            "lat": 12.9467,
            "lng": 77.5302
          },
          {
            "name": "Pantharapalya (Nayandahalli)",
            "lat": 12.9413,
            "lng": 77.5234
          },
          {
            "name": "Rajarajeshwari Nagar",
            "lat": 12.9361,
            "lng": 77.515
          },
          {
            "name": "Jnanabharathi",
            "lat": 12.9345,
            "lng": 77.5065
          },
          {
            "name": "Pattanagere",
            "lat": 12.9272,
            "lng": 77.4981
          },
          {
            "name": "Kengeri Bus Terminal",
            "lat": 12.9158,
            "lng": 77.4862
          },
          {
            "name": "Kengeri",
            "lat": 12.9078,
            "lng": 77.4765
          },
          {
            "name": "Challaghatta",
            "lat": 12.8974,
            "lng": 77.4612
          }
        ]
      },
      {
        "id": "blr-green",
        "name": "Green Line",
        "colorHex": "#22c55e",
        "corridor": "Madavara ↔ Silk Institute",
        "lengthKm": "33.5 km (32 stations)",
        "frequency": "5–7 min peak",
        "firstTrain": "05:00 AM",
        "lastTrain": "11:00 PM",
        "stops": [
          {
            "name": "Madavara",
            "lat": 13.0638,
            "lng": 77.4754
          },
          {
            "name": "Chikkabidarakallu",
            "lat": 13.0581,
            "lng": 77.484
          },
          {
            "name": "Manjunathanagara",
            "lat": 13.0528,
            "lng": 77.4922
          },
          {
            "name": "Nagasandra",
            "lat": 13.048,
            "lng": 77.5001
          },
          {
            "name": "Dasarahalli",
            "lat": 13.0431,
            "lng": 77.5112
          },
          {
            "name": "Jalahalli",
            "lat": 13.0382,
            "lng": 77.5201
          },
          {
            "name": "Peenya Industry",
            "lat": 13.0358,
            "lng": 77.5262
          },
          {
            "name": "Peenya",
            "lat": 13.0318,
            "lng": 77.5332
          },
          {
            "name": "Goraguntepalya",
            "lat": 13.0285,
            "lng": 77.5412
          },
          {
            "name": "Yesvantpur",
            "lat": 13.0232,
            "lng": 77.55,
            "railStationCode": "YPR"
          },
          {
            "name": "Sandal Soap Factory",
            "lat": 13.0142,
            "lng": 77.5535
          },
          {
            "name": "Mahalakshmi",
            "lat": 13.0084,
            "lng": 77.5502
          },
          {
            "name": "Rajajinagar",
            "lat": 12.9998,
            "lng": 77.5552
          },
          {
            "name": "Kuvempu Road",
            "lat": 12.9958,
            "lng": 77.5612
          },
          {
            "name": "Srirampura",
            "lat": 12.9921,
            "lng": 77.5681
          },
          {
            "name": "Mantri Square Sampige Road",
            "lat": 12.9892,
            "lng": 77.5712
          },
          {
            "name": "Nadaprabhu Kempegowda (Majestic)",
            "lat": 12.9757,
            "lng": 77.5728,
            "isInterchange": true,
            "interchangeLines": [
              "Purple Line"
            ],
            "railStationCode": "SBC",
            "platformByTerminal": {
              "Madavara": "Platform 3",
              "Silk Institute": "Platform 4"
            }
          },
          {
            "name": "Chickpete",
            "lat": 12.9665,
            "lng": 77.5746
          },
          {
            "name": "KR Market",
            "lat": 12.9592,
            "lng": 77.5748
          },
          {
            "name": "National College",
            "lat": 12.9501,
            "lng": 77.5742
          },
          {
            "name": "Lalbagh",
            "lat": 12.9432,
            "lng": 77.5802
          },
          {
            "name": "South End Circle",
            "lat": 12.9372,
            "lng": 77.5804
          },
          {
            "name": "Jayanagar",
            "lat": 12.9295,
            "lng": 77.5801
          },
          {
            "name": "RV Road",
            "lat": 12.9216,
            "lng": 77.58,
            "isInterchange": true,
            "interchangeLines": [
              "Yellow Line"
            ],
            "platformByTerminal": {
              "Madavara": "Platform 1",
              "Silk Institute": "Platform 2"
            }
          },
          {
            "name": "Banashankari",
            "lat": 12.9152,
            "lng": 77.5741
          },
          {
            "name": "JP Nagar",
            "lat": 12.9078,
            "lng": 77.5731
          },
          {
            "name": "Yelachenahalli",
            "lat": 12.896,
            "lng": 77.5701
          },
          {
            "name": "Konanakunte Cross",
            "lat": 12.8881,
            "lng": 77.5651
          },
          {
            "name": "Doddakallasandra",
            "lat": 12.8802,
            "lng": 77.5571
          },
          {
            "name": "Vajarahalli",
            "lat": 12.8732,
            "lng": 77.5482
          },
          {
            "name": "Thalaghattapura",
            "lat": 12.8681,
            "lng": 77.5392
          },
          {
            "name": "Silk Institute",
            "lat": 12.8617,
            "lng": 77.5299
          }
        ]
      },
      {
        "id": "blr-yellow",
        "name": "Yellow Line",
        "colorHex": "#eab308",
        "corridor": "RV Road ↔ Bommasandra",
        "lengthKm": "19.2 km (16 stations)",
        "frequency": "10–15 min",
        "firstTrain": "05:30 AM",
        "lastTrain": "11:00 PM",
        "stops": [
          {
            "name": "RV Road",
            "lat": 12.9216,
            "lng": 77.58,
            "isInterchange": true,
            "interchangeLines": [
              "Green Line"
            ],
            "platformByTerminal": {
              "Delta Electronics Bommasandra": "Platform 3",
              "RV Road": "Platform 4"
            }
          },
          {
            "name": "Ragigudda",
            "lat": 12.9185,
            "lng": 77.5885
          },
          {
            "name": "Jayadeva Hospital",
            "lat": 12.9165,
            "lng": 77.599,
            "isInterchange": true,
            "interchangeLines": [
              "Pink Line"
            ],
            "platformByTerminal": {
              "RV Road": "Platform 1",
              "Delta Electronics Bommasandra": "Platform 2"
            }
          },
          {
            "name": "BTM Layout",
            "lat": 12.9162,
            "lng": 77.6105
          },
          {
            "name": "Central Silk Board",
            "lat": 12.9166,
            "lng": 77.6212
          },
          {
            "name": "Bommanahalli",
            "lat": 12.9055,
            "lng": 77.6271
          },
          {
            "name": "Hongasandra",
            "lat": 12.8982,
            "lng": 77.6348
          },
          {
            "name": "Kudlu Gate",
            "lat": 12.8901,
            "lng": 77.6419
          },
          {
            "name": "Singasandra",
            "lat": 12.8811,
            "lng": 77.6481
          },
          {
            "name": "Hosa Road",
            "lat": 12.871,
            "lng": 77.6541
          },
          {
            "name": "Beratena Agrahara",
            "lat": 12.8619,
            "lng": 77.6602
          },
          {
            "name": "Electronic City",
            "lat": 12.8488,
            "lng": 77.6655
          },
          {
            "name": "Konappana Agrahara",
            "lat": 12.842,
            "lng": 77.671
          },
          {
            "name": "Huskur Road",
            "lat": 12.8352,
            "lng": 77.6793
          },
          {
            "name": "Biocon Hebbagodi",
            "lat": 12.828,
            "lng": 77.6875
          },
          {
            "name": "Delta Electronics Bommasandra",
            "lat": 12.8199,
            "lng": 77.6958
          }
        ]
      },
      {
        "id": "blr-pink",
        "name": "Pink Line (Priority Stretch)",
        "colorHex": "#ec4899",
        "corridor": "Kalena Agrahara ↔ S.G. Palya",
        "lengthKm": "7.5 km (6 stations)",
        "frequency": "10–15 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "10:30 PM",
        "stops": [
          {
            "name": "Kalena Agrahara",
            "lat": 12.8825,
            "lng": 77.5975
          },
          {
            "name": "Hulimavu",
            "lat": 12.8905,
            "lng": 77.5978
          },
          {
            "name": "IIM Bangalore",
            "lat": 12.8985,
            "lng": 77.5982
          },
          {
            "name": "JP Nagar 4th Phase",
            "lat": 12.9075,
            "lng": 77.5985
          },
          {
            "name": "Jayadeva Hospital",
            "lat": 12.9165,
            "lng": 77.599,
            "isInterchange": true,
            "interchangeLines": [
              "Yellow Line"
            ],
            "platformByTerminal": {
              "S.G. Palya (Tavarekere)": "Platform 3",
              "Kalena Agrahara": "Platform 4"
            }
          },
          {
            "name": "S.G. Palya (Tavarekere)",
            "lat": 12.9275,
            "lng": 77.601
          }
        ]
      }
    ]
  },
  {
    "id": "kolkata",
    "city": "Kolkata",
    "state": "West Bengal",
    "operator": "Metro Railway Kolkata (Indian Railways)",
    "fareRange": "₹5 – ₹50",
    "ticketApps": "Metro Ride Kolkata • NCMC • UTS / Smart Card",
    "suburbanHint": "Underwater Hooghly tunnel connects Howrah Station directly to Esplanade & Sealdah",
    "railHubCode": "HWH",
    "centerLat": 22.5726,
    "centerLng": 88.3639,
    "lines": [
      {
        "id": "ccu-blue",
        "name": "Blue Line (North–South)",
        "colorHex": "#2563eb",
        "corridor": "Dakshineswar ↔ Kavi Subhash (New Garia)",
        "lengthKm": "32.3 km (26 stations)",
        "frequency": "5–7 min",
        "firstTrain": "06:50 AM",
        "lastTrain": "10:35 PM",
        "stops": [
          {
            "name": "Dakshineswar",
            "lat": 22.654,
            "lng": 88.3638,
            "railStationCode": "DAKE"
          },
          {
            "name": "Baranagar",
            "lat": 22.6429,
            "lng": 88.3713
          },
          {
            "name": "Noapara",
            "lat": 22.628,
            "lng": 88.3792,
            "isInterchange": true,
            "interchangeLines": [
              "Yellow Line (Airport)"
            ],
            "platformByTerminal": {
              "Dakshineswar": "Platform 1",
              "Kavi Subhash (New Garia)": "Platform 2"
            }
          },
          {
            "name": "Dum Dum",
            "lat": 22.6183,
            "lng": 88.3846,
            "railStationCode": "DDJ"
          },
          {
            "name": "Belgachia",
            "lat": 22.6033,
            "lng": 88.3824
          },
          {
            "name": "Shyambazar",
            "lat": 22.5936,
            "lng": 88.3776
          },
          {
            "name": "Shobhabazar Sutanuti",
            "lat": 22.5855,
            "lng": 88.3703
          },
          {
            "name": "Girish Park",
            "lat": 22.5786,
            "lng": 88.3643
          },
          {
            "name": "Mahatma Gandhi Road",
            "lat": 22.5758,
            "lng": 88.3614
          },
          {
            "name": "Central",
            "lat": 22.5694,
            "lng": 88.3582
          },
          {
            "name": "Chandni Chowk",
            "lat": 22.5649,
            "lng": 88.3551
          },
          {
            "name": "Esplanade",
            "lat": 22.563,
            "lng": 88.3512,
            "isInterchange": true,
            "interchangeLines": [
              "Green Line (East–West Underwater)"
            ],
            "platformByTerminal": {
              "Dakshineswar": "Platform 1",
              "Kavi Subhash (New Garia)": "Platform 2"
            }
          },
          {
            "name": "Park Street",
            "lat": 22.5539,
            "lng": 88.3508
          },
          {
            "name": "Maidan",
            "lat": 22.5446,
            "lng": 88.3481
          },
          {
            "name": "Rabindra Sadan",
            "lat": 22.5401,
            "lng": 88.348
          },
          {
            "name": "Netaji Bhavan",
            "lat": 22.5323,
            "lng": 88.3475
          },
          {
            "name": "Jatin Das Park",
            "lat": 22.5209,
            "lng": 88.3444
          },
          {
            "name": "Kalighat",
            "lat": 22.5134,
            "lng": 88.3448
          },
          {
            "name": "Rabindra Sarobar",
            "lat": 22.5028,
            "lng": 88.3482
          },
          {
            "name": "Mahanayak Uttam Kumar (Tollygunge)",
            "lat": 22.4939,
            "lng": 88.3481
          },
          {
            "name": "Netaji (Kudghat)",
            "lat": 22.4831,
            "lng": 88.3463
          },
          {
            "name": "Masterda Surya Sen",
            "lat": 22.4764,
            "lng": 88.3562
          },
          {
            "name": "Gitanjali",
            "lat": 22.4735,
            "lng": 88.3683
          },
          {
            "name": "Kavi Nazrul",
            "lat": 22.4662,
            "lng": 88.3805
          },
          {
            "name": "Shahid Khudiram",
            "lat": 22.4679,
            "lng": 88.3916
          },
          {
            "name": "Kavi Subhash (New Garia)",
            "lat": 22.4719,
            "lng": 88.3981,
            "isInterchange": true,
            "interchangeLines": [
              "Orange Line"
            ],
            "platformByTerminal": {
              "Dakshineswar": "Platform 1",
              "Kavi Subhash (New Garia)": "Platform 2"
            }
          }
        ]
      },
      {
        "id": "ccu-green",
        "name": "Green Line (East–West Underwater)",
        "colorHex": "#10b981",
        "corridor": "Howrah Maidan ↔ Salt Lake Sector V",
        "lengthKm": "16.6 km (12 stations)",
        "frequency": "8–12 min",
        "firstTrain": "07:00 AM",
        "lastTrain": "09:45 PM",
        "stops": [
          {
            "name": "Howrah Maidan",
            "lat": 22.5839,
            "lng": 88.3333
          },
          {
            "name": "Howrah Station",
            "lat": 22.5833,
            "lng": 88.3424,
            "railStationCode": "HWH"
          },
          {
            "name": "Mahakaran",
            "lat": 22.5735,
            "lng": 88.3488
          },
          {
            "name": "Esplanade",
            "lat": 22.563,
            "lng": 88.3512,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line (North–South)"
            ],
            "platformByTerminal": {
              "Salt Lake Sector V": "Platform 1",
              "Howrah Maidan": "Platform 2"
            }
          },
          {
            "name": "Sealdah",
            "lat": 22.5658,
            "lng": 88.3703,
            "railStationCode": "SDAH"
          },
          {
            "name": "Phoolbagan",
            "lat": 22.5714,
            "lng": 88.3861
          },
          {
            "name": "Salt Lake Stadium",
            "lat": 22.5756,
            "lng": 88.4013
          },
          {
            "name": "Bengal Chemical",
            "lat": 22.5794,
            "lng": 88.4087
          },
          {
            "name": "City Centre",
            "lat": 22.5859,
            "lng": 88.4116
          },
          {
            "name": "Central Park",
            "lat": 22.5883,
            "lng": 88.4155
          },
          {
            "name": "Karunamoyee",
            "lat": 22.5855,
            "lng": 88.4237
          },
          {
            "name": "Salt Lake Sector V",
            "lat": 22.5769,
            "lng": 88.4338
          }
        ]
      },
      {
        "id": "ccu-purple",
        "name": "Purple Line",
        "colorHex": "#a855f7",
        "corridor": "Joka ↔ Majerhat",
        "lengthKm": "7.7 km (7 stations)",
        "frequency": "20 min",
        "firstTrain": "08:30 AM",
        "lastTrain": "08:00 PM",
        "stops": [
          {
            "name": "Joka",
            "lat": 22.4533,
            "lng": 88.3025
          },
          {
            "name": "Thakurpukur",
            "lat": 22.4641,
            "lng": 88.3032
          },
          {
            "name": "Sakher Bazar",
            "lat": 22.4762,
            "lng": 88.3034
          },
          {
            "name": "Behala Chowrasta",
            "lat": 22.4879,
            "lng": 88.3051
          },
          {
            "name": "Behala Bazar",
            "lat": 22.4989,
            "lng": 88.3133
          },
          {
            "name": "Taratala",
            "lat": 22.5113,
            "lng": 88.3212
          },
          {
            "name": "Majerhat",
            "lat": 22.5233,
            "lng": 88.3288,
            "railStationCode": "MJT"
          }
        ]
      },
      {
        "id": "ccu-orange",
        "name": "Orange Line",
        "colorHex": "#f97316",
        "corridor": "Kavi Subhash (New Garia) ↔ Beleghata",
        "lengthKm": "9.8 km (9 stations)",
        "frequency": "15–20 min",
        "firstTrain": "08:00 AM",
        "lastTrain": "09:00 PM",
        "stops": [
          {
            "name": "Kavi Subhash (New Garia)",
            "lat": 22.4719,
            "lng": 88.3981,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line (North–South)"
            ],
            "platformByTerminal": {
              "Beleghata": "Platform 3",
              "Kavi Subhash (New Garia)": "Platform 4"
            }
          },
          {
            "name": "Satyajit Ray",
            "lat": 22.4842,
            "lng": 88.3965
          },
          {
            "name": "Jyotirindra Nandi",
            "lat": 22.4951,
            "lng": 88.3952
          },
          {
            "name": "Kavi Sukanta",
            "lat": 22.5063,
            "lng": 88.3938
          },
          {
            "name": "Hemanta Mukhopadhyay (Ruby More)",
            "lat": 22.5173,
            "lng": 88.3941
          },
          {
            "name": "VIP Bazar",
            "lat": 22.5312,
            "lng": 88.3957
          },
          {
            "name": "Ritwik Ghatak",
            "lat": 22.5422,
            "lng": 88.3961
          },
          {
            "name": "Barun Sengupta",
            "lat": 22.5531,
            "lng": 88.3968
          },
          {
            "name": "Beleghata",
            "lat": 22.5652,
            "lng": 88.3975
          }
        ]
      },
      {
        "id": "ccu-yellow",
        "name": "Yellow Line (Airport)",
        "colorHex": "#eab308",
        "corridor": "Noapara ↔ Jai Hind (Kolkata Airport)",
        "lengthKm": "7.0 km (4 stations)",
        "frequency": "15 min",
        "firstTrain": "07:30 AM",
        "lastTrain": "09:30 PM",
        "stops": [
          {
            "name": "Noapara",
            "lat": 22.628,
            "lng": 88.3792,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line (North–South)"
            ],
            "platformByTerminal": {
              "Noapara": "Platform 3",
              "Jai Hind (Kolkata Airport)": "Platform 4"
            }
          },
          {
            "name": "Dum Dum Cantonment",
            "lat": 22.6432,
            "lng": 88.4014
          },
          {
            "name": "Jessore Road",
            "lat": 22.647,
            "lng": 88.425
          },
          {
            "name": "Jai Hind (Kolkata Airport)",
            "lat": 22.652,
            "lng": 88.4463
          }
        ]
      }
    ]
  },
  {
    "id": "chennai",
    "city": "Chennai",
    "state": "Tamil Nadu",
    "operator": "CMRL (Chennai Metro Rail)",
    "fareRange": "₹10 – ₹50",
    "ticketApps": "CMRL Mobile App • WhatsApp • Paytm • NCMC",
    "suburbanHint": "Interconnects Chennai Central (MAS), Egmore (MS), Guindy & Airport suburban stations",
    "railHubCode": "MAS",
    "centerLat": 13.0604,
    "centerLng": 80.2496,
    "lines": [
      {
        "id": "maa-blue",
        "name": "Blue Line",
        "colorHex": "#2563eb",
        "corridor": "Wimco Nagar Depot ↔ Chennai International Airport",
        "lengthKm": "32.6 km (26 stations)",
        "frequency": "5–8 min",
        "firstTrain": "04:55 AM",
        "lastTrain": "11:00 PM",
        "stops": [
          {
            "name": "Wimco Nagar Depot",
            "lat": 13.1843,
            "lng": 80.3091
          },
          {
            "name": "Wimco Nagar",
            "lat": 13.1783,
            "lng": 80.3052
          },
          {
            "name": "Thiruvottriyur",
            "lat": 13.1678,
            "lng": 80.3015
          },
          {
            "name": "Thiruvottriyur Theradi",
            "lat": 13.1604,
            "lng": 80.2989
          },
          {
            "name": "Kaladipet",
            "lat": 13.1531,
            "lng": 80.2961
          },
          {
            "name": "Toll Gate",
            "lat": 13.1448,
            "lng": 80.2932
          },
          {
            "name": "New Washermanpet",
            "lat": 13.1362,
            "lng": 80.2905
          },
          {
            "name": "Tondiarpet",
            "lat": 13.1265,
            "lng": 80.2874
          },
          {
            "name": "Sir Theagaraya College",
            "lat": 13.1169,
            "lng": 80.2843
          },
          {
            "name": "Washermanpet",
            "lat": 13.1092,
            "lng": 80.2811
          },
          {
            "name": "Mannadi",
            "lat": 13.0954,
            "lng": 80.2831
          },
          {
            "name": "High Court",
            "lat": 13.0886,
            "lng": 80.28
          },
          {
            "name": "MGR Central (Chennai Central)",
            "lat": 13.0821,
            "lng": 80.2735,
            "isInterchange": true,
            "interchangeLines": [
              "Green Line"
            ],
            "railStationCode": "MAS",
            "platformByTerminal": {
              "Chennai International Airport": "Platform 5",
              "Wimco Nagar Depot": "Platform 6"
            }
          },
          {
            "name": "Government Estate",
            "lat": 13.0691,
            "lng": 80.2682
          },
          {
            "name": "LIC",
            "lat": 13.0624,
            "lng": 80.2645
          },
          {
            "name": "Thousand Lights",
            "lat": 13.056,
            "lng": 80.2612
          },
          {
            "name": "AG-DMS",
            "lat": 13.0478,
            "lng": 80.257
          },
          {
            "name": "Teynampet",
            "lat": 13.0405,
            "lng": 80.2533
          },
          {
            "name": "Nandanam",
            "lat": 13.0318,
            "lng": 80.2466
          },
          {
            "name": "Saidapet",
            "lat": 13.0234,
            "lng": 80.2288
          },
          {
            "name": "Little Mount",
            "lat": 13.0162,
            "lng": 80.2215
          },
          {
            "name": "Guindy",
            "lat": 13.0085,
            "lng": 80.2127,
            "railStationCode": "GDY"
          },
          {
            "name": "Arignar Anna Alandur",
            "lat": 13.0044,
            "lng": 80.2014,
            "isInterchange": true,
            "interchangeLines": [
              "Green Line"
            ],
            "platformByTerminal": {
              "Chennai International Airport": "Platform 1",
              "Wimco Nagar Depot": "Platform 2"
            }
          },
          {
            "name": "Nanganallur Road",
            "lat": 12.9962,
            "lng": 80.1894
          },
          {
            "name": "Meenambakkam",
            "lat": 12.9877,
            "lng": 80.1765
          },
          {
            "name": "Chennai International Airport",
            "lat": 12.9811,
            "lng": 80.1636,
            "railStationCode": "TLM"
          }
        ]
      },
      {
        "id": "maa-green",
        "name": "Green Line",
        "colorHex": "#22c55e",
        "corridor": "MGR Central ↔ St. Thomas Mount (via Koyambedu)",
        "lengthKm": "22.0 km (17 stations)",
        "frequency": "5–8 min",
        "firstTrain": "05:00 AM",
        "lastTrain": "11:00 PM",
        "stops": [
          {
            "name": "MGR Central (Chennai Central)",
            "lat": 13.0821,
            "lng": 80.2735,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "railStationCode": "MAS",
            "platformByTerminal": {
              "St. Thomas Mount": "Platforms 1–4",
              "MGR Central (Chennai Central)": "Platforms 1–4"
            }
          },
          {
            "name": "Egmore",
            "lat": 13.0791,
            "lng": 80.2606,
            "railStationCode": "MS"
          },
          {
            "name": "Nehru Park",
            "lat": 13.0804,
            "lng": 80.251
          },
          {
            "name": "Kilpauk",
            "lat": 13.0782,
            "lng": 80.2435
          },
          {
            "name": "Pachaiyappa's College",
            "lat": 13.0762,
            "lng": 80.2332
          },
          {
            "name": "Shenoy Nagar",
            "lat": 13.0789,
            "lng": 80.2264
          },
          {
            "name": "Anna Nagar East",
            "lat": 13.0845,
            "lng": 80.2189
          },
          {
            "name": "Anna Nagar Tower",
            "lat": 13.0852,
            "lng": 80.2093
          },
          {
            "name": "Thirumangalam",
            "lat": 13.0811,
            "lng": 80.2001
          },
          {
            "name": "Koyambedu",
            "lat": 13.0732,
            "lng": 80.1945
          },
          {
            "name": "CMBT",
            "lat": 13.0674,
            "lng": 80.1959
          },
          {
            "name": "Arumbakkam",
            "lat": 13.0601,
            "lng": 80.2023
          },
          {
            "name": "Vadapalani",
            "lat": 13.0512,
            "lng": 80.2124
          },
          {
            "name": "Ashok Nagar",
            "lat": 13.0354,
            "lng": 80.2101
          },
          {
            "name": "Ekkattuthangal",
            "lat": 13.0212,
            "lng": 80.2065
          },
          {
            "name": "Arignar Anna Alandur",
            "lat": 13.0044,
            "lng": 80.2014,
            "isInterchange": true,
            "interchangeLines": [
              "Blue Line"
            ],
            "platformByTerminal": {
              "St. Thomas Mount": "Platform 3",
              "MGR Central (Chennai Central)": "Platform 4"
            }
          },
          {
            "name": "St. Thomas Mount",
            "lat": 12.9951,
            "lng": 80.1987,
            "railStationCode": "STM"
          }
        ]
      }
    ]
  },
  {
    "id": "pune",
    "city": "Pune",
    "state": "Maharashtra",
    "operator": "MahaMetro (Pune Metro)",
    "fareRange": "₹10 – ₹35",
    "ticketApps": "Pune Metro App • WhatsApp • Ek Pune NCMC",
    "suburbanHint": "Directly serves Pune Junction, Shivajinagar & Pimpri suburban hubs",
    "railHubCode": "PUNE",
    "centerLat": 18.5289,
    "centerLng": 73.8567,
    "lines": [
      {
        "id": "pnq-purple",
        "name": "Purple Line",
        "colorHex": "#9333ea",
        "corridor": "PCMC Bhavan ↔ Swargate",
        "lengthKm": "16.6 km (14 stations)",
        "frequency": "7–10 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "10:00 PM",
        "stops": [
          {
            "name": "PCMC Bhavan",
            "lat": 18.6275,
            "lng": 73.803
          },
          {
            "name": "Sant Tukaram Nagar",
            "lat": 18.621,
            "lng": 73.8121
          },
          {
            "name": "Bhosari (Nashik Phata)",
            "lat": 18.6133,
            "lng": 73.8189
          },
          {
            "name": "Kasarwadi",
            "lat": 18.6042,
            "lng": 73.8227,
            "railStationCode": "KSWD"
          },
          {
            "name": "Phugewadi",
            "lat": 18.5898,
            "lng": 73.828
          },
          {
            "name": "Dapodi",
            "lat": 18.578,
            "lng": 73.8331
          },
          {
            "name": "Bopodi",
            "lat": 18.5674,
            "lng": 73.8373
          },
          {
            "name": "Khadki",
            "lat": 18.5562,
            "lng": 73.8416
          },
          {
            "name": "Range Hills",
            "lat": 18.5451,
            "lng": 73.8454
          },
          {
            "name": "Shivajinagar",
            "lat": 18.5326,
            "lng": 73.8484,
            "railStationCode": "SVJR"
          },
          {
            "name": "District Court (Civil Court)",
            "lat": 18.5256,
            "lng": 73.8549,
            "isInterchange": true,
            "interchangeLines": [
              "Aqua Line"
            ],
            "platformByTerminal": {
              "Swargate": "Platform 3",
              "PCMC Bhavan": "Platform 4"
            }
          },
          {
            "name": "Kasba Peth",
            "lat": 18.5185,
            "lng": 73.8554
          },
          {
            "name": "Mahatma Phule Mandai",
            "lat": 18.5112,
            "lng": 73.8559
          },
          {
            "name": "Swargate",
            "lat": 18.5018,
            "lng": 73.8586
          }
        ]
      },
      {
        "id": "pnq-aqua",
        "name": "Aqua Line",
        "colorHex": "#06b6d4",
        "corridor": "Vanaz ↔ Ramwadi",
        "lengthKm": "15.7 km (16 stations)",
        "frequency": "7–10 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "10:00 PM",
        "stops": [
          {
            "name": "Vanaz",
            "lat": 18.5088,
            "lng": 73.7937
          },
          {
            "name": "Anand Nagar",
            "lat": 18.5095,
            "lng": 73.8033
          },
          {
            "name": "Ideal Colony",
            "lat": 18.5113,
            "lng": 73.8164
          },
          {
            "name": "Nal Stop",
            "lat": 18.5134,
            "lng": 73.8269
          },
          {
            "name": "Garware College",
            "lat": 18.5163,
            "lng": 73.8358
          },
          {
            "name": "Deccan Gymkhana",
            "lat": 18.5178,
            "lng": 73.8419
          },
          {
            "name": "Chhatrapati Sambhaji Udyan",
            "lat": 18.5198,
            "lng": 73.8471
          },
          {
            "name": "PMC Bhavan",
            "lat": 18.5225,
            "lng": 73.8514
          },
          {
            "name": "District Court (Civil Court)",
            "lat": 18.5256,
            "lng": 73.8549,
            "isInterchange": true,
            "interchangeLines": [
              "Purple Line"
            ],
            "platformByTerminal": {
              "Ramwadi": "Platform 1",
              "Vanaz": "Platform 2"
            }
          },
          {
            "name": "Mangalwar Peth (RTO)",
            "lat": 18.5285,
            "lng": 73.8642
          },
          {
            "name": "Pune Railway Station",
            "lat": 18.529,
            "lng": 73.8735,
            "railStationCode": "PUNE"
          },
          {
            "name": "Ruby Hall Clinic",
            "lat": 18.5322,
            "lng": 73.8811
          },
          {
            "name": "Bund Garden",
            "lat": 18.5385,
            "lng": 73.8887
          },
          {
            "name": "Yerwada",
            "lat": 18.5451,
            "lng": 73.896
          },
          {
            "name": "Kalyani Nagar",
            "lat": 18.5509,
            "lng": 73.9035
          },
          {
            "name": "Ramwadi",
            "lat": 18.5563,
            "lng": 73.9138
          }
        ]
      }
    ]
  },
  {
    "id": "ahmedabad",
    "city": "Ahmedabad & Gandhinagar",
    "state": "Gujarat",
    "operator": "GMRC (Gujarat Metro Rail Corporation)",
    "fareRange": "₹5 – ₹40",
    "ticketApps": "Ahmedabad Metro App • Paytm • NCMC",
    "railHubCode": "ADI",
    "centerLat": 23.045,
    "centerLng": 72.585,
    "lines": [
      {
        "id": "adi-blue",
        "name": "East–West (Blue) Corridor",
        "colorHex": "#2563eb",
        "corridor": "Thaltej Gam ↔ Vastral Gam",
        "lengthKm": "21.1 km (18 stations)",
        "frequency": "8–12 min",
        "firstTrain": "06:20 AM",
        "lastTrain": "10:00 PM",
        "stops": [
          {
            "name": "Thaltej Gam",
            "lat": 23.0508,
            "lng": 72.5023
          },
          {
            "name": "Thaltej",
            "lat": 23.0497,
            "lng": 72.5162
          },
          {
            "name": "Doordarshan Kendra",
            "lat": 23.0471,
            "lng": 72.5273
          },
          {
            "name": "Gurukul Road",
            "lat": 23.0416,
            "lng": 72.5367
          },
          {
            "name": "Gujarat University",
            "lat": 23.0368,
            "lng": 72.5444
          },
          {
            "name": "Commerce Six Roads",
            "lat": 23.0336,
            "lng": 72.5529
          },
          {
            "name": "SP Stadium",
            "lat": 23.0334,
            "lng": 72.5606
          },
          {
            "name": "Old High Court",
            "lat": 23.0333,
            "lng": 72.5694,
            "isInterchange": true,
            "interchangeLines": [
              "North–South Red"
            ],
            "platformByTerminal": {
              "Vastral Gam": "Platform 1",
              "Thaltej Gam": "Platform 2"
            }
          },
          {
            "name": "Shahpur",
            "lat": 23.0315,
            "lng": 72.5791
          },
          {
            "name": "Gheekanta",
            "lat": 23.0286,
            "lng": 72.5868
          },
          {
            "name": "Kalupur Railway Station",
            "lat": 23.0265,
            "lng": 72.5999,
            "railStationCode": "ADI"
          },
          {
            "name": "Kankaria East",
            "lat": 23.0155,
            "lng": 72.6084
          },
          {
            "name": "Apparel Park",
            "lat": 23.0107,
            "lng": 72.6181
          },
          {
            "name": "Amraiwadi",
            "lat": 23.0063,
            "lng": 72.6253
          },
          {
            "name": "Rabari Colony",
            "lat": 23.0034,
            "lng": 72.6348
          },
          {
            "name": "Vastral",
            "lat": 23.0012,
            "lng": 72.6465
          },
          {
            "name": "Nirant Cross Road",
            "lat": 22.9998,
            "lng": 72.6569
          },
          {
            "name": "Vastral Gam",
            "lat": 22.9985,
            "lng": 72.6652
          }
        ]
      },
      {
        "id": "adi-red",
        "name": "North–South Red & Gandhinagar",
        "colorHex": "#ef4444",
        "corridor": "APMC ↔ Motera Stadium ↔ Mahatma Mandir",
        "lengthKm": "39.6 km (34 stations)",
        "frequency": "10–15 min",
        "firstTrain": "06:20 AM",
        "lastTrain": "10:00 PM",
        "stops": [
          {
            "name": "APMC",
            "lat": 22.997,
            "lng": 72.5515
          },
          {
            "name": "Jivraj Park",
            "lat": 23.0037,
            "lng": 72.5462
          },
          {
            "name": "Rajivnagar",
            "lat": 23.0084,
            "lng": 72.5443
          },
          {
            "name": "Shreyas",
            "lat": 23.0136,
            "lng": 72.5524
          },
          {
            "name": "Paldi",
            "lat": 23.0185,
            "lng": 72.5622
          },
          {
            "name": "Gandhigram",
            "lat": 23.0253,
            "lng": 72.5661
          },
          {
            "name": "Old High Court",
            "lat": 23.0333,
            "lng": 72.5694,
            "isInterchange": true,
            "interchangeLines": [
              "East–West (Blue) Corridor"
            ],
            "platformByTerminal": {
              "APMC": "Platform 3",
              "Mahatma Mandir": "Platform 4"
            }
          },
          {
            "name": "Usmanpura",
            "lat": 23.0401,
            "lng": 72.5678
          },
          {
            "name": "Vijaynagar",
            "lat": 23.0481,
            "lng": 72.5677
          },
          {
            "name": "Vadaj",
            "lat": 23.0571,
            "lng": 72.5702
          },
          {
            "name": "Ranip",
            "lat": 23.0665,
            "lng": 72.5766
          },
          {
            "name": "AEC",
            "lat": 23.0748,
            "lng": 72.5865
          },
          {
            "name": "Sabarmati Railway Station",
            "lat": 23.0847,
            "lng": 72.592,
            "railStationCode": "SBIB"
          },
          {
            "name": "Sabarmati",
            "lat": 23.0908,
            "lng": 72.595
          },
          {
            "name": "Motera Stadium",
            "lat": 23.0966,
            "lng": 72.5966
          },
          {
            "name": "Koteshwar Road",
            "lat": 23.1055,
            "lng": 72.605
          },
          {
            "name": "Vishwakarma College",
            "lat": 23.1125,
            "lng": 72.612
          },
          {
            "name": "Tapovan Circle",
            "lat": 23.1205,
            "lng": 72.6195
          },
          {
            "name": "Narmada Canal",
            "lat": 23.1285,
            "lng": 72.6275
          },
          {
            "name": "Koba Circle",
            "lat": 23.1365,
            "lng": 72.6345
          },
          {
            "name": "Juna Koba",
            "lat": 23.1435,
            "lng": 72.64
          },
          {
            "name": "Koba Gaam",
            "lat": 23.1495,
            "lng": 72.6445
          },
          {
            "name": "GNLU",
            "lat": 23.1543,
            "lng": 72.6475,
            "isInterchange": true,
            "interchangeLines": [
              "GIFT City Branch"
            ]
          },
          {
            "name": "Raysan",
            "lat": 23.162,
            "lng": 72.6478
          },
          {
            "name": "Randesan",
            "lat": 23.171,
            "lng": 72.6485
          },
          {
            "name": "Dholakuva Circle",
            "lat": 23.18,
            "lng": 72.6495
          },
          {
            "name": "Infocity",
            "lat": 23.189,
            "lng": 72.6502
          },
          {
            "name": "Sector-1 Gandhinagar",
            "lat": 23.198,
            "lng": 72.6512
          },
          {
            "name": "Sector-10A",
            "lat": 23.2045,
            "lng": 72.653
          },
          {
            "name": "Sachivalaya",
            "lat": 23.21,
            "lng": 72.655
          },
          {
            "name": "Akshardham",
            "lat": 23.2145,
            "lng": 72.6572
          },
          {
            "name": "Juna Sachivalaya",
            "lat": 23.2175,
            "lng": 72.659
          },
          {
            "name": "Sector-16",
            "lat": 23.2202,
            "lng": 72.6608
          },
          {
            "name": "Mahatma Mandir",
            "lat": 23.2238,
            "lng": 72.6633
          }
        ]
      },
      {
        "id": "adi-gift",
        "name": "GIFT City Branch",
        "colorHex": "#a855f7",
        "corridor": "GNLU ↔ GIFT City",
        "lengthKm": "5.4 km (3 stations)",
        "frequency": "15–20 min",
        "firstTrain": "07:00 AM",
        "lastTrain": "09:30 PM",
        "stops": [
          {
            "name": "GNLU",
            "lat": 23.1543,
            "lng": 72.6475,
            "isInterchange": true,
            "interchangeLines": [
              "North–South Red & Gandhinagar"
            ]
          },
          {
            "name": "PDEU (PDPU)",
            "lat": 23.154,
            "lng": 72.666
          },
          {
            "name": "GIFT City",
            "lat": 23.1534,
            "lng": 72.6855
          }
        ]
      }
    ]
  },
  {
    "id": "kochi",
    "city": "Kochi",
    "state": "Kerala",
    "operator": "KMRL (Kochi Metro + Water Metro)",
    "fareRange": "₹10 – ₹60",
    "ticketApps": "Kochi1 • WhatsApp • Paytm • NCMC",
    "railHubCode": "ERS",
    "centerLat": 9.995,
    "centerLng": 76.305,
    "lines": [
      {
        "id": "cok-aqua",
        "name": "Line 1 (Aluva – Tripunithura)",
        "colorHex": "#0ea5e9",
        "corridor": "Aluva ↔ Thrippunithura Terminal",
        "lengthKm": "28.1 km (25 stations)",
        "frequency": "7–10 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "10:30 PM",
        "stops": [
          {
            "name": "Aluva",
            "lat": 10.1098,
            "lng": 76.3496,
            "railStationCode": "AWY"
          },
          {
            "name": "Pulinchodu",
            "lat": 10.0953,
            "lng": 76.3458
          },
          {
            "name": "Companypady",
            "lat": 10.0854,
            "lng": 76.342
          },
          {
            "name": "Ambattukavu",
            "lat": 10.0757,
            "lng": 76.3372
          },
          {
            "name": "Muttom",
            "lat": 10.0641,
            "lng": 76.3318
          },
          {
            "name": "Kalamassery",
            "lat": 10.0529,
            "lng": 76.3224,
            "railStationCode": "KLMR"
          },
          {
            "name": "Cochin University (CUSAT)",
            "lat": 10.0415,
            "lng": 76.3169
          },
          {
            "name": "Pathadipalam",
            "lat": 10.0321,
            "lng": 76.3125
          },
          {
            "name": "Edappally",
            "lat": 10.0258,
            "lng": 76.3085
          },
          {
            "name": "Changampuzha Park",
            "lat": 10.0149,
            "lng": 76.3031
          },
          {
            "name": "Palarivattom",
            "lat": 10.0059,
            "lng": 76.3011
          },
          {
            "name": "JLN Stadium",
            "lat": 9.9986,
            "lng": 76.2985
          },
          {
            "name": "Kaloor",
            "lat": 9.9936,
            "lng": 76.2918
          },
          {
            "name": "Town Hall (Ernakulam North)",
            "lat": 9.9885,
            "lng": 76.2864,
            "railStationCode": "ERN"
          },
          {
            "name": "MG Road",
            "lat": 9.9832,
            "lng": 76.2823
          },
          {
            "name": "Maharaja's College",
            "lat": 9.9742,
            "lng": 76.2835
          },
          {
            "name": "Ernakulam South",
            "lat": 9.9693,
            "lng": 76.2905,
            "railStationCode": "ERS"
          },
          {
            "name": "Kadavanthra",
            "lat": 9.9669,
            "lng": 76.2985
          },
          {
            "name": "Elamkulam",
            "lat": 9.9671,
            "lng": 76.3085
          },
          {
            "name": "Vyttila (Mobility Hub)",
            "lat": 9.9655,
            "lng": 76.3195,
            "isInterchange": true,
            "interchangeLines": [
              "Kochi Water Metro"
            ],
            "platformByTerminal": {
              "Aluva": "Platform 1",
              "Thrippunithura Terminal": "Platform 2"
            }
          },
          {
            "name": "Thaikoodam",
            "lat": 9.9569,
            "lng": 76.3229
          },
          {
            "name": "Petta",
            "lat": 9.9492,
            "lng": 76.3298
          },
          {
            "name": "Vadakkekotta",
            "lat": 9.9482,
            "lng": 76.3402
          },
          {
            "name": "SN Junction",
            "lat": 9.9495,
            "lng": 76.3463
          },
          {
            "name": "Thrippunithura Terminal",
            "lat": 9.9511,
            "lng": 76.3515,
            "railStationCode": "TRTR"
          }
        ]
      }
    ]
  },
  {
    "id": "lucknow",
    "city": "Lucknow",
    "state": "Uttar Pradesh",
    "operator": "UPMRC (Lucknow Metro)",
    "fareRange": "₹10 – ₹60",
    "ticketApps": "Lucknow Metro App • GoSmart Card • NCMC",
    "railHubCode": "LKO",
    "centerLat": 26.8467,
    "centerLng": 80.935,
    "lines": [
      {
        "id": "lko-red",
        "name": "Red Line (North–South)",
        "colorHex": "#ef4444",
        "corridor": "CCS Airport ↔ Munshi Pulia",
        "lengthKm": "22.9 km (21 stations)",
        "frequency": "5–8 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "10:00 PM",
        "stops": [
          {
            "name": "CCS International Airport",
            "lat": 26.7663,
            "lng": 80.8802
          },
          {
            "name": "Amausi",
            "lat": 26.7758,
            "lng": 80.8871
          },
          {
            "name": "Transport Nagar",
            "lat": 26.7904,
            "lng": 80.8951
          },
          {
            "name": "Krishna Nagar",
            "lat": 26.8005,
            "lng": 80.899
          },
          {
            "name": "Singar Nagar",
            "lat": 26.8078,
            "lng": 80.9008
          },
          {
            "name": "Alambagh",
            "lat": 26.814,
            "lng": 80.9025
          },
          {
            "name": "Alambagh Bus Station",
            "lat": 26.8197,
            "lng": 80.9082
          },
          {
            "name": "Mawaiya",
            "lat": 26.8262,
            "lng": 80.9142
          },
          {
            "name": "Durgapuri",
            "lat": 26.83,
            "lng": 80.9179
          },
          {
            "name": "Charbagh Railway Station",
            "lat": 26.8322,
            "lng": 80.921,
            "railStationCode": "LKO"
          },
          {
            "name": "Hussainganj",
            "lat": 26.8424,
            "lng": 80.9328
          },
          {
            "name": "Sachivalaya",
            "lat": 26.8478,
            "lng": 80.9399
          },
          {
            "name": "Hazratganj",
            "lat": 26.8523,
            "lng": 80.9448
          },
          {
            "name": "KD Singh Babu Stadium",
            "lat": 26.8591,
            "lng": 80.9435
          },
          {
            "name": "Vishwavidyalaya",
            "lat": 26.8668,
            "lng": 80.9384
          },
          {
            "name": "IT College",
            "lat": 26.875,
            "lng": 80.9378
          },
          {
            "name": "Badshah Nagar",
            "lat": 26.8768,
            "lng": 80.9482,
            "railStationCode": "BNZ"
          },
          {
            "name": "Lekhraj Market",
            "lat": 26.8752,
            "lng": 80.9632
          },
          {
            "name": "Bhootnath Market",
            "lat": 26.8732,
            "lng": 80.9734
          },
          {
            "name": "Indira Nagar",
            "lat": 26.875,
            "lng": 80.983
          },
          {
            "name": "Munshi Pulia",
            "lat": 26.8779,
            "lng": 80.9904
          }
        ]
      }
    ]
  },
  {
    "id": "jaipur",
    "city": "Jaipur",
    "state": "Rajasthan",
    "operator": "JMRC (Jaipur Metro)",
    "fareRange": "₹10 – ₹30",
    "ticketApps": "JMRC Portal • Smart Card",
    "railHubCode": "JP",
    "centerLat": 26.905,
    "centerLng": 75.7873,
    "lines": [
      {
        "id": "jai-pink",
        "name": "Pink Line",
        "colorHex": "#ec4899",
        "corridor": "Mansarovar ↔ Badi Chaupar",
        "lengthKm": "11.9 km (11 stations)",
        "frequency": "8–12 min",
        "firstTrain": "05:20 AM",
        "lastTrain": "10:20 PM",
        "stops": [
          {
            "name": "Mansarovar",
            "lat": 26.8794,
            "lng": 75.7499
          },
          {
            "name": "New Aatish Market",
            "lat": 26.8854,
            "lng": 75.7587
          },
          {
            "name": "Vivek Vihar",
            "lat": 26.8911,
            "lng": 75.7665
          },
          {
            "name": "Shyam Nagar",
            "lat": 26.8974,
            "lng": 75.7729
          },
          {
            "name": "Ram Nagar",
            "lat": 26.9031,
            "lng": 75.7771
          },
          {
            "name": "Civil Lines",
            "lat": 26.9096,
            "lng": 75.7813
          },
          {
            "name": "Jaipur Railway Station",
            "lat": 26.9186,
            "lng": 75.7899,
            "railStationCode": "JP"
          },
          {
            "name": "Sindhi Camp",
            "lat": 26.9212,
            "lng": 75.8002
          },
          {
            "name": "Chandpole",
            "lat": 26.9264,
            "lng": 75.8075
          },
          {
            "name": "Chhoti Chaupar",
            "lat": 26.9248,
            "lng": 75.8184
          },
          {
            "name": "Badi Chaupar",
            "lat": 26.9231,
            "lng": 75.8288
          }
        ]
      }
    ]
  },
  {
    "id": "nagpur",
    "city": "Nagpur",
    "state": "Maharashtra",
    "operator": "MahaMetro (Nagpur Metro)",
    "fareRange": "₹10 – ₹35",
    "ticketApps": "Nagpur Metro App • MahaCard • WhatsApp",
    "railHubCode": "NGP",
    "centerLat": 21.1458,
    "centerLng": 79.0882,
    "lines": [
      {
        "id": "ngp-orange",
        "name": "Orange Line",
        "colorHex": "#f97316",
        "corridor": "Automotive Square ↔ Khapri (Airport)",
        "lengthKm": "19.6 km (18 stations)",
        "frequency": "10 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "10:00 PM",
        "stops": [
          {
            "name": "Automotive Square",
            "lat": 21.2012,
            "lng": 79.1068
          },
          {
            "name": "Nari Road",
            "lat": 21.1901,
            "lng": 79.105
          },
          {
            "name": "Indora Square",
            "lat": 21.1812,
            "lng": 79.1012
          },
          {
            "name": "Kadvi Chowk",
            "lat": 21.1704,
            "lng": 79.0979
          },
          {
            "name": "Gaddi Godam Square",
            "lat": 21.161,
            "lng": 79.0935
          },
          {
            "name": "Kasturchand Park",
            "lat": 21.1528,
            "lng": 79.0895
          },
          {
            "name": "Zero Mile Freedom Park",
            "lat": 21.1478,
            "lng": 79.0856
          },
          {
            "name": "Sitabuldi",
            "lat": 21.1445,
            "lng": 79.0837,
            "isInterchange": true,
            "interchangeLines": [
              "Aqua Line"
            ],
            "platformByTerminal": {
              "Automotive Square": "Platform 1",
              "Khapri": "Platform 2"
            }
          },
          {
            "name": "Congress Nagar",
            "lat": 21.1355,
            "lng": 79.0825
          },
          {
            "name": "Rahate Colony",
            "lat": 21.1284,
            "lng": 79.078
          },
          {
            "name": "Ajni Square",
            "lat": 21.1213,
            "lng": 79.0738,
            "railStationCode": "AJNI"
          },
          {
            "name": "Chhatrapati Square",
            "lat": 21.1111,
            "lng": 79.0702
          },
          {
            "name": "Jaiprakash Nagar",
            "lat": 21.1023,
            "lng": 79.0675
          },
          {
            "name": "Ujjwal Nagar",
            "lat": 21.095,
            "lng": 79.0652
          },
          {
            "name": "Airport",
            "lat": 21.0882,
            "lng": 79.0637
          },
          {
            "name": "Airport South",
            "lat": 21.0791,
            "lng": 79.061
          },
          {
            "name": "New Airport",
            "lat": 21.0704,
            "lng": 79.0591
          },
          {
            "name": "Khapri",
            "lat": 21.0583,
            "lng": 79.0562
          }
        ]
      },
      {
        "id": "ngp-aqua",
        "name": "Aqua Line",
        "colorHex": "#06b6d4",
        "corridor": "Prajapati Nagar ↔ Lokmanya Nagar",
        "lengthKm": "18.6 km (20 stations)",
        "frequency": "10 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "10:00 PM",
        "stops": [
          {
            "name": "Prajapati Nagar",
            "lat": 21.1544,
            "lng": 79.1348
          },
          {
            "name": "Vaishnodevi Square",
            "lat": 21.1522,
            "lng": 79.1245
          },
          {
            "name": "Ambedkar Square",
            "lat": 21.1494,
            "lng": 79.1158
          },
          {
            "name": "Telephone Exchange",
            "lat": 21.1462,
            "lng": 79.1089
          },
          {
            "name": "Chittar Oli Chowk",
            "lat": 21.144,
            "lng": 79.1021
          },
          {
            "name": "Agrasen Square",
            "lat": 21.1455,
            "lng": 79.0974
          },
          {
            "name": "Dosar Vaishya Square",
            "lat": 21.1481,
            "lng": 79.0932
          },
          {
            "name": "Nagpur Railway Station",
            "lat": 21.1501,
            "lng": 79.0894,
            "railStationCode": "NGP"
          },
          {
            "name": "Cotton Market",
            "lat": 21.146,
            "lng": 79.0862
          },
          {
            "name": "Sitabuldi",
            "lat": 21.1445,
            "lng": 79.0837,
            "isInterchange": true,
            "interchangeLines": [
              "Orange Line"
            ],
            "platformByTerminal": {
              "Prajapati Nagar": "Platform 3",
              "Lokmanya Nagar": "Platform 4"
            }
          },
          {
            "name": "Jhansi Rani Square",
            "lat": 21.1415,
            "lng": 79.0782
          },
          {
            "name": "Institution of Engineers",
            "lat": 21.1398,
            "lng": 79.0701
          },
          {
            "name": "Shankar Nagar Square",
            "lat": 21.1373,
            "lng": 79.0626
          },
          {
            "name": "LAD Square",
            "lat": 21.1351,
            "lng": 79.0543
          },
          {
            "name": "Dharampeth College",
            "lat": 21.1332,
            "lng": 79.0471
          },
          {
            "name": "Subhash Nagar",
            "lat": 21.1301,
            "lng": 79.0392
          },
          {
            "name": "Rachana Ring Road Junction",
            "lat": 21.126,
            "lng": 79.0311
          },
          {
            "name": "Vasudev Nagar",
            "lat": 21.1212,
            "lng": 79.023
          },
          {
            "name": "Bansi Nagar",
            "lat": 21.1161,
            "lng": 79.0152
          },
          {
            "name": "Lokmanya Nagar",
            "lat": 21.1089,
            "lng": 79.004
          }
        ]
      }
    ]
  },
  {
    "id": "kanpur",
    "city": "Kanpur",
    "state": "Uttar Pradesh",
    "operator": "UPMRC (Kanpur Metro)",
    "fareRange": "₹10 – ₹30",
    "ticketApps": "Kanpur Metro App • NCMC",
    "railHubCode": "CNB",
    "centerLat": 26.475,
    "centerLng": 80.305,
    "lines": [
      {
        "id": "knp-orange",
        "name": "Orange Line",
        "colorHex": "#f97316",
        "corridor": "IIT Kanpur ↔ Kanpur Central",
        "lengthKm": "16.0 km (14 stations)",
        "frequency": "7–10 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "10:00 PM",
        "stops": [
          {
            "name": "IIT Kanpur",
            "lat": 26.5123,
            "lng": 80.2329
          },
          {
            "name": "Kalyanpur",
            "lat": 26.5042,
            "lng": 80.2531,
            "railStationCode": "KAP"
          },
          {
            "name": "SPM Hospital",
            "lat": 26.4988,
            "lng": 80.2628
          },
          {
            "name": "Vishwavidyalaya (CSJM)",
            "lat": 26.4943,
            "lng": 80.2709
          },
          {
            "name": "Gurudev Chauraha",
            "lat": 26.4904,
            "lng": 80.2814
          },
          {
            "name": "Geeta Nagar",
            "lat": 26.486,
            "lng": 80.2911
          },
          {
            "name": "Rawatpur",
            "lat": 26.4809,
            "lng": 80.3005,
            "railStationCode": "RPO"
          },
          {
            "name": "LLR Hospital",
            "lat": 26.4775,
            "lng": 80.3062
          },
          {
            "name": "Moti Jheel",
            "lat": 26.4755,
            "lng": 80.3134
          },
          {
            "name": "Chunniganj",
            "lat": 26.4742,
            "lng": 80.3264
          },
          {
            "name": "Naveen Market",
            "lat": 26.4721,
            "lng": 80.3355
          },
          {
            "name": "Bada Chauraha",
            "lat": 26.4708,
            "lng": 80.3432
          },
          {
            "name": "Nayaganj",
            "lat": 26.4632,
            "lng": 80.3495
          },
          {
            "name": "Kanpur Central",
            "lat": 26.4539,
            "lng": 80.351,
            "railStationCode": "CNB"
          }
        ]
      }
    ]
  },
  {
    "id": "agra",
    "city": "Agra",
    "state": "Uttar Pradesh",
    "operator": "UPMRC (Agra Metro)",
    "fareRange": "₹10 – ₹30",
    "ticketApps": "Agra Metro App • NCMC",
    "railHubCode": "AGC",
    "centerLat": 27.171,
    "centerLng": 78.035,
    "lines": [
      {
        "id": "agr-yellow",
        "name": "Yellow Line (Priority)",
        "colorHex": "#eab308",
        "corridor": "Taj East Gate ↔ Mankameshwar Mandir",
        "lengthKm": "6.0 km (6 stations)",
        "frequency": "8–10 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "10:00 PM",
        "stops": [
          {
            "name": "Taj East Gate",
            "lat": 27.1592,
            "lng": 78.0579
          },
          {
            "name": "Shaheed Captain Shubham Gupta",
            "lat": 27.161,
            "lng": 78.0495
          },
          {
            "name": "Fatehabad Road",
            "lat": 27.1625,
            "lng": 78.0422
          },
          {
            "name": "Taj Mahal",
            "lat": 27.1695,
            "lng": 78.0365
          },
          {
            "name": "Dr. Ambedkar Chowk (Agra Fort)",
            "lat": 27.1795,
            "lng": 78.0211,
            "railStationCode": "AF"
          },
          {
            "name": "Mankameshwar Mandir",
            "lat": 27.1846,
            "lng": 78.0154
          }
        ]
      }
    ]
  },
  {
    "id": "indore",
    "city": "Indore",
    "state": "Madhya Pradesh",
    "operator": "MPMRCL (Indore Metro)",
    "fareRange": "₹20 – ₹40",
    "ticketApps": "Indore Metro Counter QR • NCMC",
    "railHubCode": "INDB",
    "centerLat": 22.765,
    "centerLng": 75.822,
    "lines": [
      {
        "id": "idr-yellow",
        "name": "Yellow Line (Super Priority)",
        "colorHex": "#eab308",
        "corridor": "Gandhi Nagar ↔ Super Corridor 3",
        "lengthKm": "6.0 km (5 stations)",
        "frequency": "15–30 min",
        "firstTrain": "08:00 AM",
        "lastTrain": "08:00 PM",
        "stops": [
          {
            "name": "Gandhi Nagar (Devi Ahilya Bai Holkar)",
            "lat": 22.7483,
            "lng": 75.8054
          },
          {
            "name": "Super Corridor 6",
            "lat": 22.7582,
            "lng": 75.8152
          },
          {
            "name": "Super Corridor 5",
            "lat": 22.7654,
            "lng": 75.8224
          },
          {
            "name": "Super Corridor 4",
            "lat": 22.7712,
            "lng": 75.8295
          },
          {
            "name": "Super Corridor 3",
            "lat": 22.7785,
            "lng": 75.838
          }
        ]
      }
    ]
  },
  {
    "id": "patna",
    "city": "Patna",
    "state": "Bihar",
    "operator": "PMRCL (Patna Metro)",
    "fareRange": "₹15 – ₹30",
    "ticketApps": "Station QR • NCMC",
    "railHubCode": "PNBE",
    "centerLat": 25.588,
    "centerLng": 85.184,
    "lines": [
      {
        "id": "pat-blue",
        "name": "Blue Line (Priority Corridor)",
        "colorHex": "#3b82f6",
        "corridor": "New ISBT ↔ Bhootnath",
        "lengthKm": "6.1 km (3 stations)",
        "frequency": "15–20 min",
        "firstTrain": "08:00 AM",
        "lastTrain": "10:00 PM",
        "stops": [
          {
            "name": "New ISBT",
            "lat": 25.5812,
            "lng": 85.1921
          },
          {
            "name": "Zero Mile",
            "lat": 25.5882,
            "lng": 85.184
          },
          {
            "name": "Bhootnath",
            "lat": 25.5955,
            "lng": 85.174
          }
        ]
      }
    ]
  },
  {
    "id": "bhopal",
    "city": "Bhopal",
    "state": "Madhya Pradesh",
    "operator": "MPMRCL (Bhoj Metro)",
    "fareRange": "₹20 – ₹40",
    "ticketApps": "Bhoj Metro QR • NCMC",
    "railHubCode": "RKMP",
    "centerLat": 23.235,
    "centerLng": 77.434,
    "lines": [
      {
        "id": "bpl-orange",
        "name": "Orange Line (Priority Corridor)",
        "colorHex": "#f97316",
        "corridor": "AIIMS Bhopal ↔ Subhash Nagar",
        "lengthKm": "7.2 km (8 stations)",
        "frequency": "15–20 min",
        "firstTrain": "07:00 AM",
        "lastTrain": "09:00 PM",
        "stops": [
          {
            "name": "AIIMS Bhopal",
            "lat": 23.2087,
            "lng": 77.4561
          },
          {
            "name": "Alkapuri",
            "lat": 23.2141,
            "lng": 77.4509
          },
          {
            "name": "DRM Office",
            "lat": 23.2188,
            "lng": 77.4452
          },
          {
            "name": "Rani Kamalapati (Habibganj)",
            "lat": 23.2225,
            "lng": 77.4394,
            "railStationCode": "RKMP"
          },
          {
            "name": "MP Nagar",
            "lat": 23.2315,
            "lng": 77.434
          },
          {
            "name": "DB Mall / Board Office Square",
            "lat": 23.2375,
            "lng": 77.4321
          },
          {
            "name": "Kendriya Vidyalaya",
            "lat": 23.2441,
            "lng": 77.4302
          },
          {
            "name": "Subhash Nagar",
            "lat": 23.2498,
            "lng": 77.4285
          }
        ]
      }
    ]
  },
  {
    "id": "rrts-ncr",
    "city": "Delhi – Meerut RRTS",
    "state": "Delhi / Uttar Pradesh",
    "operator": "NCRTC (Namo Bharat RapidX & Meerut Metro)",
    "fareRange": "₹20 – ₹150",
    "ticketApps": "RRTS Connect • NCMC • Paytm",
    "suburbanHint": "160 km/h Namo Bharat semi-high-speed corridor + integrated Meerut Metro",
    "railHubCode": "ANVT",
    "centerLat": 28.78,
    "centerLng": 77.48,
    "lines": [
      {
        "id": "ncr-namo",
        "name": "Namo Bharat RRTS & Meerut Metro",
        "colorHex": "#e11d48",
        "corridor": "Sarai Kale Khan ↔ Anand Vihar ↔ Meerut ↔ Modipuram",
        "lengthKm": "82.1 km (16 stations)",
        "frequency": "10–15 min",
        "firstTrain": "06:00 AM",
        "lastTrain": "10:00 PM",
        "stops": [
          {
            "name": "Sarai Kale Khan",
            "lat": 28.5885,
            "lng": 77.2584,
            "isInterchange": true,
            "interchangeLines": [
              "Delhi Pink Metro"
            ],
            "railStationCode": "NZM",
            "platformByTerminal": {
              "Modipuram": "Platform 1"
            }
          },
          {
            "name": "New Ashok Nagar",
            "lat": 28.5912,
            "lng": 77.3042,
            "isInterchange": true,
            "interchangeLines": [
              "Delhi Blue Metro"
            ],
            "platformByTerminal": {
              "Modipuram": "Platform 1",
              "Sarai Kale Khan": "Platform 2"
            }
          },
          {
            "name": "Anand Vihar",
            "lat": 28.6469,
            "lng": 77.316,
            "isInterchange": true,
            "interchangeLines": [
              "Delhi Blue/Pink Metro"
            ],
            "railStationCode": "ANVT",
            "platformByTerminal": {
              "Modipuram": "Platform 1",
              "Sarai Kale Khan": "Platform 2"
            }
          },
          {
            "name": "Sahibabad",
            "lat": 28.6676,
            "lng": 77.3681
          },
          {
            "name": "Ghaziabad",
            "lat": 28.6726,
            "lng": 77.4137,
            "railStationCode": "GZB"
          },
          {
            "name": "Guldhar",
            "lat": 28.708,
            "lng": 77.452
          },
          {
            "name": "Duhai",
            "lat": 28.732,
            "lng": 77.479
          },
          {
            "name": "Muradnagar",
            "lat": 28.781,
            "lng": 77.508
          },
          {
            "name": "Modinagar South",
            "lat": 28.8241,
            "lng": 77.5621
          },
          {
            "name": "Modinagar North",
            "lat": 28.8437,
            "lng": 77.5835
          },
          {
            "name": "Meerut South",
            "lat": 28.9047,
            "lng": 77.6328
          },
          {
            "name": "Partapur",
            "lat": 28.921,
            "lng": 77.656
          },
          {
            "name": "Rithani",
            "lat": 28.932,
            "lng": 77.674
          },
          {
            "name": "Shatabdi Nagar",
            "lat": 28.948,
            "lng": 77.69
          },
          {
            "name": "Begumpul",
            "lat": 28.983,
            "lng": 77.702
          },
          {
            "name": "Modipuram",
            "lat": 29.03,
            "lng": 77.709
          }
        ]
      }
    ]
  }
];
