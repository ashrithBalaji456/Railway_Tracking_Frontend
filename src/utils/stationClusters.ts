// Station clusters for Indian Railway major city / twin-station hubs
// Enables "Search nearby stations" (All Stations) feature with dynamic GPS radius discovery

import { getStationCoordsSync, getStationsMetaSync } from './staticDataLoader';

// Official Indian Railways PRS City Cluster Hubs
export const STATION_CLUSTERS: Record<string, { city: string; stations: string[] }> = {
  // Warangal / Kazipet
  WL: { city: 'Warangal', stations: ['WL', 'KZJ'] },
  KZJ: { city: 'Warangal', stations: ['WL', 'KZJ'] },

  // Tirupati / Renigunta
  TPTY: { city: 'Tirupati', stations: ['TPTY', 'RU'] },
  RU: { city: 'Tirupati', stations: ['TPTY', 'RU'] },

  // Hyderabad / Secunderabad
  SC: { city: 'Hyderabad', stations: ['SC', 'HYB', 'KCG', 'LPI', 'CHZ'] },
  HYB: { city: 'Hyderabad', stations: ['SC', 'HYB', 'KCG', 'LPI', 'CHZ'] },
  KCG: { city: 'Hyderabad', stations: ['SC', 'HYB', 'KCG', 'LPI', 'CHZ'] },
  LPI: { city: 'Hyderabad', stations: ['SC', 'HYB', 'KCG', 'LPI', 'CHZ'] },
  CHZ: { city: 'Hyderabad', stations: ['SC', 'HYB', 'KCG', 'LPI', 'CHZ'] },

  // Delhi NCR
  NDLS: { city: 'Delhi', stations: ['NDLS', 'DLI', 'NZM', 'ANVT', 'DEC', 'GZB'] },
  DLI: { city: 'Delhi', stations: ['NDLS', 'DLI', 'NZM', 'ANVT', 'DEC', 'GZB'] },
  NZM: { city: 'Delhi', stations: ['NDLS', 'DLI', 'NZM', 'ANVT', 'DEC', 'GZB'] },
  ANVT: { city: 'Delhi', stations: ['NDLS', 'DLI', 'NZM', 'ANVT', 'DEC', 'GZB'] },
  DEC: { city: 'Delhi', stations: ['NDLS', 'DLI', 'NZM', 'ANVT', 'DEC', 'GZB'] },
  GZB: { city: 'Delhi', stations: ['NDLS', 'DLI', 'NZM', 'ANVT', 'DEC', 'GZB'] },

  // Mumbai
  CSMT: { city: 'Mumbai', stations: ['CSMT', 'MMCT', 'BDTS', 'BVI', 'LTT', 'DR', 'KYN', 'TNA'] },
  MMCT: { city: 'Mumbai', stations: ['CSMT', 'MMCT', 'BDTS', 'BVI', 'LTT', 'DR', 'KYN', 'TNA'] },
  BDTS: { city: 'Mumbai', stations: ['CSMT', 'MMCT', 'BDTS', 'BVI', 'LTT', 'DR', 'KYN', 'TNA'] },
  BVI: { city: 'Mumbai', stations: ['CSMT', 'MMCT', 'BDTS', 'BVI', 'LTT', 'DR', 'KYN', 'TNA'] },
  LTT: { city: 'Mumbai', stations: ['CSMT', 'MMCT', 'BDTS', 'BVI', 'LTT', 'DR', 'KYN', 'TNA'] },
  DR: { city: 'Mumbai', stations: ['CSMT', 'MMCT', 'BDTS', 'BVI', 'LTT', 'DR', 'KYN', 'TNA'] },
  KYN: { city: 'Mumbai', stations: ['CSMT', 'MMCT', 'BDTS', 'BVI', 'LTT', 'DR', 'KYN', 'TNA'] },
  TNA: { city: 'Mumbai', stations: ['CSMT', 'MMCT', 'BDTS', 'BVI', 'LTT', 'DR', 'KYN', 'TNA'] },

  // Kolkata
  HWH: { city: 'Kolkata', stations: ['HWH', 'SDAH', 'KOAA', 'SHM', 'SRC'] },
  SDAH: { city: 'Kolkata', stations: ['HWH', 'SDAH', 'KOAA', 'SHM', 'SRC'] },
  KOAA: { city: 'Kolkata', stations: ['HWH', 'SDAH', 'KOAA', 'SHM', 'SRC'] },
  SHM: { city: 'Kolkata', stations: ['HWH', 'SDAH', 'KOAA', 'SHM', 'SRC'] },
  SRC: { city: 'Kolkata', stations: ['HWH', 'SDAH', 'KOAA', 'SHM', 'SRC'] },

  // Chennai
  MAS: { city: 'Chennai', stations: ['MAS', 'MS', 'PER', 'TBM'] },
  MS: { city: 'Chennai', stations: ['MAS', 'MS', 'PER', 'TBM'] },
  PER: { city: 'Chennai', stations: ['MAS', 'MS', 'PER', 'TBM'] },
  TBM: { city: 'Chennai', stations: ['MAS', 'MS', 'PER', 'TBM'] },

  // Bengaluru
  SBC: { city: 'Bengaluru', stations: ['SBC', 'YPR', 'SMVB', 'BNC', 'KJM'] },
  YPR: { city: 'Bengaluru', stations: ['SBC', 'YPR', 'SMVB', 'BNC', 'KJM'] },
  SMVB: { city: 'Bengaluru', stations: ['SBC', 'YPR', 'SMVB', 'BNC', 'KJM'] },
  BNC: { city: 'Bengaluru', stations: ['SBC', 'YPR', 'SMVB', 'BNC', 'KJM'] },
  KJM: { city: 'Bengaluru', stations: ['SBC', 'YPR', 'SMVB', 'BNC', 'KJM'] },

  // Ahmedabad
  ADI: { city: 'Ahmedabad', stations: ['ADI', 'SBT', 'CLDY', 'MAN'] },
  SBT: { city: 'Ahmedabad', stations: ['ADI', 'SBT', 'CLDY', 'MAN'] },
  CLDY: { city: 'Ahmedabad', stations: ['ADI', 'SBT', 'CLDY', 'MAN'] },
  MAN: { city: 'Ahmedabad', stations: ['ADI', 'SBT', 'CLDY', 'MAN'] },

  // Pune
  PUNE: { city: 'Pune', stations: ['PUNE', 'SVJR', 'CCH', 'PMP'] },
  SVJR: { city: 'Pune', stations: ['PUNE', 'SVJR', 'CCH', 'PMP'] },
  CCH: { city: 'Pune', stations: ['PUNE', 'SVJR', 'CCH', 'PMP'] },
  PMP: { city: 'Pune', stations: ['PUNE', 'SVJR', 'CCH', 'PMP'] },

  // Vijayawada
  BZA: { city: 'Vijayawada', stations: ['BZA', 'RYP'] },
  RYP: { city: 'Vijayawada', stations: ['BZA', 'RYP'] },

  // Visakhapatnam
  VSKP: { city: 'Visakhapatnam', stations: ['VSKP', 'DVD'] },
  DVD: { city: 'Visakhapatnam', stations: ['VSKP', 'DVD'] },

  // Bhopal
  BPL: { city: 'Bhopal', stations: ['BPL', 'RKMP'] },
  RKMP: { city: 'Bhopal', stations: ['BPL', 'RKMP'] },

  // Jaipur
  JP: { city: 'Jaipur', stations: ['JP', 'GADJ', 'DKBJ'] },
  GADJ: { city: 'Jaipur', stations: ['JP', 'GADJ', 'DKBJ'] },
  DKBJ: { city: 'Jaipur', stations: ['JP', 'GADJ', 'DKBJ'] },

  // Patna
  PNBE: { city: 'Patna', stations: ['PNBE', 'PPTA', 'DNR', 'RJPB'] },
  PPTA: { city: 'Patna', stations: ['PNBE', 'PPTA', 'DNR', 'RJPB'] },
  DNR: { city: 'Patna', stations: ['PNBE', 'PPTA', 'DNR', 'RJPB'] },
  RJPB: { city: 'Patna', stations: ['PNBE', 'PPTA', 'DNR', 'RJPB'] },

  // Varanasi
  BSB: { city: 'Varanasi', stations: ['BSB', 'BSBS', 'DDU'] },
  BSBS: { city: 'Varanasi', stations: ['BSB', 'BSBS', 'DDU'] },
  DDU: { city: 'Varanasi', stations: ['BSB', 'BSBS', 'DDU'] },

  // Lucknow
  LKO: { city: 'Lucknow', stations: ['LKO', 'LJN', 'ASH', 'BNZ'] },
  LJN: { city: 'Lucknow', stations: ['LKO', 'LJN', 'ASH', 'BNZ'] },
  ASH: { city: 'Lucknow', stations: ['LKO', 'LJN', 'ASH', 'BNZ'] },
  BNZ: { city: 'Lucknow', stations: ['LKO', 'LJN', 'ASH', 'BNZ'] },

  // Coimbatore
  CBE: { city: 'Coimbatore', stations: ['CBE', 'CBF', 'PTJ'] },
  CBF: { city: 'Coimbatore', stations: ['CBE', 'CBF', 'PTJ'] },
  PTJ: { city: 'Coimbatore', stations: ['CBE', 'CBF', 'PTJ'] },

  // Kochi / Ernakulam
  ERS: { city: 'Kochi', stations: ['ERS', 'ERN', 'AWY'] },
  ERN: { city: 'Kochi', stations: ['ERS', 'ERN', 'AWY'] },
  AWY: { city: 'Kochi', stations: ['ERS', 'ERN', 'AWY'] },

  // Thiruvananthapuram
  TVC: { city: 'Thiruvananthapuram', stations: ['TVC', 'KCVL'] },
  KCVL: { city: 'Thiruvananthapuram', stations: ['TVC', 'KCVL'] },

  // Bhubaneswar / Cuttack
  BBS: { city: 'Bhubaneswar', stations: ['BBS', 'BBSN', 'CTC'] },
  BBSN: { city: 'Bhubaneswar', stations: ['BBS', 'BBSN', 'CTC'] },
  CTC: { city: 'Bhubaneswar', stations: ['BBS', 'BBSN', 'CTC'] },

  // Guwahati
  GHY: { city: 'Guwahati', stations: ['GHY', 'KYQ'] },
  KYQ: { city: 'Guwahati', stations: ['GHY', 'KYQ'] },

  // Godavari Valley (Coal Belt) Corridor
  MCI: { city: 'Mancherial', stations: ['MCI', 'RDM', 'BPA', 'SKZR', 'PDPL'] },
  RDM: { city: 'Ramagundam', stations: ['RDM', 'MCI', 'BPA', 'PDPL', 'SKZR'] },
  BPA: { city: 'Bellampalli', stations: ['BPA', 'MCI', 'RDM', 'SKZR', 'PDPL'] },
  SKZR: { city: 'Sirpur Kaghaznagar', stations: ['SKZR', 'BPA', 'MCI', 'RDM', 'PDPL'] },
  PDPL: { city: 'Peddapalli', stations: ['PDPL', 'RDM', 'MCI', 'BPA', 'SKZR'] },

  // Vadodara
  BRC: { city: 'Vadodara', stations: ['BRC', 'CYI'] },
  CYI: { city: 'Vadodara', stations: ['BRC', 'CYI'] },

  // Surat / Udhna
  ST: { city: 'Surat', stations: ['ST', 'UDN'] },
  UDN: { city: 'Surat', stations: ['ST', 'UDN'] },

  // Nagpur
  NGP: { city: 'Nagpur', stations: ['NGP', 'AJNI'] },
  AJNI: { city: 'Nagpur', stations: ['NGP', 'AJNI'] },

  // Kanpur
  CNB: { city: 'Kanpur', stations: ['CNB', 'GOY'] },
  GOY: { city: 'Kanpur', stations: ['CNB', 'GOY'] },

  // Prayagraj
  PRYJ: { city: 'Prayagraj', stations: ['PRYJ', 'PCOI'] },
  PCOI: { city: 'Prayagraj', stations: ['PRYJ', 'PCOI'] },

  // Agra
  AGC: { city: 'Agra', stations: ['AGC', 'AF', 'RKM'] },
  AF: { city: 'Agra', stations: ['AGC', 'AF', 'RKM'] },
  RKM: { city: 'Agra', stations: ['AGC', 'AF', 'RKM'] },

  // Gwalior
  GWL: { city: 'Gwalior', stations: ['GWL', 'BLNR'] },
  BLNR: { city: 'Gwalior', stations: ['GWL', 'BLNR'] },

  // Jabalpur
  JBP: { city: 'Jabalpur', stations: ['JBP', 'MML'] },
  MML: { city: 'Jabalpur', stations: ['JBP', 'MML'] },

  // Indore
  INDB: { city: 'Indore', stations: ['INDB', 'LMNR'] },
  LMNR: { city: 'Indore', stations: ['INDB', 'LMNR'] },

  // Kota
  KOTA: { city: 'Kota', stations: ['KOTA', 'SGAC', 'DKNT'] },
  SGAC: { city: 'Kota', stations: ['KOTA', 'SGAC', 'DKNT'] },
  DKNT: { city: 'Kota', stations: ['KOTA', 'SGAC', 'DKNT'] },

  // Jodhpur
  JU: { city: 'Jodhpur', stations: ['JU', 'BGKT'] },
  BGKT: { city: 'Jodhpur', stations: ['JU', 'BGKT'] },

  // Amritsar
  ASR: { city: 'Amritsar', stations: ['ASR', 'BEAS'] },
  BEAS: { city: 'Amritsar', stations: ['ASR', 'BEAS'] },

  // Ludhiana
  LDH: { city: 'Ludhiana', stations: ['LDH', 'DDL'] },
  DDL: { city: 'Ludhiana', stations: ['LDH', 'DDL'] },

  // Jalandhar
  JUC: { city: 'Jalandhar', stations: ['JUC', 'JRC'] },
  JRC: { city: 'Jalandhar', stations: ['JUC', 'JRC'] },

  // Kharagpur
  KGP: { city: 'Kharagpur', stations: ['KGP', 'HIJ'] },
  HIJ: { city: 'Kharagpur', stations: ['KGP', 'HIJ'] },

  // Siliguri / NJP
  NJP: { city: 'Siliguri', stations: ['NJP', 'SGUJ'] },
  SGUJ: { city: 'Siliguri', stations: ['NJP', 'SGUJ'] },

  // Dhanbad
  DHN: { city: 'Dhanbad', stations: ['DHN', 'GMO'] },
  GMO: { city: 'Dhanbad', stations: ['DHN', 'GMO'] },

  // Jamshedpur
  TATA: { city: 'Jamshedpur', stations: ['TATA', 'ADTP'] },
  ADTP: { city: 'Jamshedpur', stations: ['TATA', 'ADTP'] },

  // Ranchi
  RNC: { city: 'Ranchi', stations: ['RNC', 'HTE'] },
  HTE: { city: 'Ranchi', stations: ['RNC', 'HTE'] },

  // Raipur / Durg
  R: { city: 'Raipur', stations: ['R', 'DURG', 'BPHB'] },
  DURG: { city: 'Raipur', stations: ['R', 'DURG', 'BPHB'] },
  BPHB: { city: 'Raipur', stations: ['R', 'DURG', 'BPHB'] },

  // Bilaspur
  BSP: { city: 'Bilaspur', stations: ['BSP', 'USL'] },
  USL: { city: 'Bilaspur', stations: ['BSP', 'USL'] },

  // Haridwar / Dehradun
  HW: { city: 'Haridwar', stations: ['HW', 'DDN'] },
  DDN: { city: 'Haridwar', stations: ['HW', 'DDN'] },

  // Jammu / Katra
  JAT: { city: 'Jammu', stations: ['JAT', 'SVDK'] },
  SVDK: { city: 'Jammu', stations: ['JAT', 'SVDK'] },

  // Hubballi / Dharwad
  UBL: { city: 'Hubballi', stations: ['UBL', 'DWR'] },
  DWR: { city: 'Hubballi', stations: ['UBL', 'DWR'] },

  // Mangaluru
  MAQ: { city: 'Mangaluru', stations: ['MAQ', 'MAJN'] },
  MAJN: { city: 'Mangaluru', stations: ['MAQ', 'MAJN'] },

  // Kakinada / Samalkot
  SLO: { city: 'Kakinada', stations: ['SLO', 'CCT', 'COA'] },
  CCT: { city: 'Kakinada', stations: ['SLO', 'CCT', 'COA'] },
  COA: { city: 'Kakinada', stations: ['SLO', 'CCT', 'COA'] },

  // Goa
  MAO: { city: 'Goa', stations: ['MAO', 'KRMI', 'THVM', 'VSG'] },
  KRMI: { city: 'Goa', stations: ['MAO', 'KRMI', 'THVM', 'VSG'] },
  THVM: { city: 'Goa', stations: ['MAO', 'KRMI', 'THVM', 'VSG'] },
  VSG: { city: 'Goa', stations: ['MAO', 'KRMI', 'THVM', 'VSG'] },

  // Chandigarh & Ambala
  CDG: { city: 'Chandigarh', stations: ['CDG', 'UMB', 'KLK'] },
  UMB: { city: 'Chandigarh', stations: ['CDG', 'UMB', 'KLK'] },
  KLK: { city: 'Chandigarh', stations: ['CDG', 'UMB', 'KLK'] },

  // Haryana (GT Road Corridor)
  PNP: { city: 'Panipat', stations: ['PNP', 'SNP', 'KUN', 'KKDE'] },
  SNP: { city: 'Panipat', stations: ['PNP', 'SNP', 'KUN', 'KKDE'] },
  KUN: { city: 'Panipat', stations: ['PNP', 'SNP', 'KUN', 'KKDE'] },
  KKDE: { city: 'Panipat', stations: ['PNP', 'SNP', 'KUN', 'KKDE'] },

  // Haryana (Western Corridor)
  ROK: { city: 'Rohtak', stations: ['ROK', 'HSR', 'BNW'] },
  HSR: { city: 'Rohtak', stations: ['ROK', 'HSR', 'BNW'] },
  BNW: { city: 'Rohtak', stations: ['ROK', 'HSR', 'BNW'] },

  // Haryana (Rewari / Gurgaon)
  RE: { city: 'Rewari', stations: ['RE', 'GGN'] },
  GGN: { city: 'Rewari', stations: ['RE', 'GGN'] },

  // Himachal Pradesh (Una / Amb Andaura)
  UHL: { city: 'Una Himachal', stations: ['UHL', 'AADR', 'NLDM'] },
  AADR: { city: 'Una Himachal', stations: ['UHL', 'AADR', 'NLDM'] },
  NLDM: { city: 'Una Himachal', stations: ['UHL', 'AADR', 'NLDM'] },

  // Puducherry
  PDY: { city: 'Puducherry', stations: ['PDY', 'VM'] },
  VM: { city: 'Puducherry', stations: ['PDY', 'VM'] },

  // Tripura
  AGTL: { city: 'Agartala', stations: ['AGTL', 'DMR', 'TLMR'] },
  DMR: { city: 'Agartala', stations: ['AGTL', 'DMR', 'TLMR'] },
  TLMR: { city: 'Agartala', stations: ['AGTL', 'DMR', 'TLMR'] },

  // Nagaland
  DMV: { city: 'Dimapur', stations: ['DMV', 'DPU', 'BXJ'] },
  DPU: { city: 'Dimapur', stations: ['DMV', 'DPU', 'BXJ'] },
  BXJ: { city: 'Dimapur', stations: ['DMV', 'DPU', 'BXJ'] },

  // Arunachal Pradesh
  NHLN: { city: 'Naharlagun', stations: ['NHLN', 'HMY'] },
  HMY: { city: 'Naharlagun', stations: ['NHLN', 'HMY'] },

  // Meghalaya
  MNDP: { city: 'Mendipathar', stations: ['MNDP', 'DDNI'] },
  DDNI: { city: 'Mendipathar', stations: ['MNDP', 'DDNI'] },

  // Manipur
  JRBM: { city: 'Jiribam', stations: ['JRBM', 'SCL'] },
  SCL: { city: 'Jiribam', stations: ['JRBM', 'SCL'] },

  // Mizoram
  BHRB: { city: 'Bairabi', stations: ['BHRB', 'KTX', 'HKD'] },
  KTX: { city: 'Bairabi', stations: ['BHRB', 'KTX', 'HKD'] },
  HKD: { city: 'Bairabi', stations: ['BHRB', 'KTX', 'HKD'] },
};

// Station importance ranking for nearby station selection
const CATEGORY_WEIGHTS: Record<string, number> = {
  NSG1: 1,
  NSG2: 2,
  NSG3: 3,
  NSG4: 4,
  NSG5: 5,
  NSG6: 6,
  SG1: 7,
  SG2: 8,
  SG3: 9,
  HG1: 10,
  HG2: 11,
  HG3: 12,
};

/**
 * Calculates great-circle distance between two GPS coordinates using the Haversine formula.
 */
export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Returns list of station codes in the cluster for the given station code.
 * Dynamically resolves passenger stations within maxRadiusKm (default 30 km)
 * using GPS coordinates, while also incorporating official PRS city clusters.
 * The primary searched station is ALWAYS first in the returned array.
 */
export function getStationCluster(stationCode?: string, maxRadiusKm = 55): string[] {
  if (!stationCode) return [];
  const upper = stationCode.trim().toUpperCase();

  const result = new Set<string>();
  result.add(upper);

  // 1. Add predefined official PRS cluster stations if available
  const predefined = STATION_CLUSTERS[upper]?.stations;
  if (predefined) {
    for (const s of predefined) {
      result.add(s);
    }
  }

  const coordsMap = getStationCoordsSync();
  const metaMap = getStationsMetaSync();
  // 2. Dynamic geospatial discovery (<= maxRadiusKm)
  const originCoords = coordsMap?.[upper];
  if (coordsMap && metaMap && originCoords && originCoords.length === 2) {
    const [lat1, lon1] = originCoords;
    const nearbyCandidates: Array<{ code: string; distance: number; weight: number }> = [];

    for (const [candCode, coords] of Object.entries(coordsMap)) {
      if (candCode === upper || result.has(candCode)) continue;
      const [lat2, lon2] = coords;

      // Fast bounding box pre-filter (~0.55 deg ~= 60 km)
      if (Math.abs(lat1 - lat2) > 0.55 || Math.abs(lon1 - lon2) > 0.55) {
        continue;
      }

      const dist = haversineDistanceKm(lat1, lon1, lat2, lon2);
      if (dist <= maxRadiusKm) {
        const meta = metaMap[candCode];
        // Only include recognized passenger stations
        if (!meta) continue;
        const cat = (meta[3] || 'UNKNOWN').trim().toUpperCase().replace('-', '');
        const weight = CATEGORY_WEIGHTS[cat] ?? 15;
        nearbyCandidates.push({ code: candCode, distance: dist, weight });
      }
    }

    // Sort: prioritize major passenger stations (NSG1-NSG4) and closer distance
    nearbyCandidates.sort((a, b) => {
      if (a.weight !== b.weight) return a.weight - b.weight;
      return a.distance - b.distance;
    });

    // Add top nearby stations (limit to 5 so regional corridors are thoroughly represented)
    for (const c of nearbyCandidates.slice(0, 5)) {
      result.add(c.code);
    }
  }

  return Array.from(result);
}

/**
 * Returns great-circle distance in kilometers between two stations by code.
 */
export function getStationCoords(stationCode?: string): { lat: number; lng: number } | null {
  if (!stationCode) return null;
  const c = getStationCoordsSync()?.[stationCode.trim().toUpperCase()];
  if (!c || c.length < 2) return null;
  return { lat: c[0], lng: c[1] };
}

/**
 * Returns the canonical normalized station category (e.g. "NSG3", "NSG4", "NSG1")
 * prioritizing our updated local meta registry when present, and stripping stray hyphens.
 */
export function getStationCategory(stationCode?: string, fallbackCategory?: string): string | undefined {
  const upCode = stationCode?.trim().toUpperCase();
  if (upCode) {
    const meta = getStationsMetaSync()?.[upCode];
    const localCat = meta?.[3]?.trim().toUpperCase().replace('-', '');
    if (localCat && /^(NSG|SG|HG)[1-6]$/.test(localCat)) {
      return localCat;
    }
  }
  const fb = fallbackCategory?.trim().toUpperCase().replace('-', '');
  return fb && fb !== '' ? fb : undefined;
}

export interface NearbyStationMeta {
  code: string;
  name: string;
  lat: number | null;
  lng: number | null;
  distanceKm: number | null;
}

/**
 * Resolves metadata, coordinates, and distance from the anchor station
 * for every nearby station code in its cluster (excluding anchor itself).
 */
export function getNearbyClusterStationsMeta(
  anchorCode?: string,
  extraCodes: string[] = []
): NearbyStationMeta[] {
  if (!anchorCode && extraCodes.length === 0) return [];
  const anchorUpper = anchorCode?.trim().toUpperCase() || '';
  const clusterCodes = anchorUpper ? getStationCluster(anchorUpper) : [];
  const combined = new Set<string>();

  for (const c of clusterCodes) {
    if (c !== anchorUpper) combined.add(c);
  }
  for (const c of extraCodes) {
    const up = c?.trim().toUpperCase();
    if (up && up !== anchorUpper) combined.add(up);
  }

  const coordsMap = getStationCoordsSync();
  const metaMap = getStationsMetaSync();
  const out: NearbyStationMeta[] = [];
  for (const code of combined) {
    const coords = coordsMap?.[code];
    const meta = metaMap?.[code];
    const dist = anchorUpper ? getStationDistanceKm(anchorUpper, code) : null;
    out.push({
      code,
      name: meta?.[0] || code,
      lat: coords ? coords[0] : null,
      lng: coords ? coords[1] : null,
      distanceKm: dist !== null ? Math.round(dist * 10) / 10 : null,
    });
  }

  return out.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
}

export function getStationDistanceKm(code1?: string, code2?: string): number | null {
  if (!code1 || !code2) return null;
  const coordsMap = getStationCoordsSync();
  const c1 = coordsMap?.[code1.trim().toUpperCase()];
  const c2 = coordsMap?.[code2.trim().toUpperCase()];
  if (!c1 || !c2) return null;
  return haversineDistanceKm(c1[0], c1[1], c2[0], c2[1]);
}

/**
 * Returns the cluster city or district name if known.
 */
export function getClusterCityName(stationCode?: string): string | null {
  if (!stationCode) return null;
  const upper = stationCode.trim().toUpperCase();
  if (STATION_CLUSTERS[upper]?.city) {
    return STATION_CLUSTERS[upper].city;
  }
  const meta = getStationsMetaSync()?.[upper];
  if (meta) {
    // meta format: [name, state, zone, category, district]
    return meta[4] || meta[0] || null;
  }
  return null;
}

/**
 * Checks whether a connecting route via `transferCode` is backtracking
 * (i.e. moving in the opposite direction, further away from destination than origin).
 */
export function isBacktrackingRoute(srcCode?: string, transferCode?: string, dstCode?: string): boolean {
  if (!srcCode || !transferCode || !dstCode) return false;
  const s = srcCode.trim().toUpperCase();
  const t = transferCode.trim().toUpperCase();
  const d = dstCode.trim().toUpperCase();

  const coordsMap = getStationCoordsSync();
  const sCoords = coordsMap?.[s];
  const tCoords = coordsMap?.[t];
  const dCoords = coordsMap?.[d];

  if (!sCoords || !tCoords || !dCoords) return false;

  const distSrcDst = haversineDistanceKm(sCoords[0], sCoords[1], dCoords[0], dCoords[1]);
  const distTransDst = haversineDistanceKm(tCoords[0], tCoords[1], dCoords[0], dCoords[1]);

  // If transfer station is further from destination than origin by more than 30 km,
  // the journey is backtracking (traveling backwards away from destination).
  return distTransDst > distSrcDst + 30.0;
}
