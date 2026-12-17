export type TransitLineId = 'line-1' | 'line-2';

export interface StationPlatform {
  stopId: string;       // OneBusAway stop ID, e.g. "1_99611" or "40_99611"
  cardinalDirection: 'Northbound' | 'Southbound' | 'Eastbound' | 'Westbound';
  terminalDestination: string; // e.g. "Lynnwood City Center", "Angle Lake", "Downtown Redmond"
}

export interface Station {
  id: string;             // Unique slug e.g. "capitol-hill"
  name: string;           // "Capitol Hill"
  shortName?: string;     // Optional abbreviated name
  address?: string;       // Optional physical street address
  lines: TransitLineId[]; // ['line-1']
  platforms: {
    northbound?: StationPlatform;
    southbound?: StationPlatform;
    eastbound?: StationPlatform;
    westbound?: StationPlatform;
  };
}

export interface TransitArrival {
  tripId: string;
  routeName: string;           // "1 Line" or "2 Line"
  destination: string;         // e.g. "Angle Lake"
  direction: 'Northbound' | 'Southbound' | 'Eastbound' | 'Westbound';
  scheduledDepartureTime: number; // Unix timestamp in ms
  predictedDepartureTime: number | null; // Unix timestamp in ms
  isRealtime: boolean;         // True if live GPS tracking available
  delaySeconds: number;        // Real-time delay (>0 late, <0 early, 0 on-time)
  statusText: string;          // "On Time", "+2m Delay", "Early", "Scheduled"
  statusType: 'ontime' | 'delayed' | 'delayed-severe' | 'early' | 'scheduled';
}

export interface StationArrivals {
  station: Station;
  lastUpdated: number;
  dir1Fetched?: boolean;
  dir2Fetched?: boolean;
  dir1Unavailable?: boolean;
  dir2Unavailable?: boolean;
  direction1: {
    platform: StationPlatform;
    arrivals: TransitArrival[];
  };
  direction2: {
    platform: StationPlatform;
    arrivals: TransitArrival[];
  };
}

export type RefreshIntervalSeconds = 30 | 60 | 120;
export type DeparturesLimit = 2 | 3 | 4;

export interface AppSettings {
  timeFormat24Hour: boolean;
  refreshIntervalSeconds: RefreshIntervalSeconds;
  departuresPerPlatform: DeparturesLimit;
}

export type AlertSeverity = 'SEVERE' | 'WARNING' | 'INFO';

export interface ServiceAlert {
  id: string;
  severity: AlertSeverity;
  effect: string;
  lines: TransitLineId[];
  stationIds: string[];
  header: string;
  description: string;
  url: string | null;
  activeStartMs: number | null;
  activeEndMs: number | null;
}

export interface ServiceAlertsFeed {
  alerts: ServiceAlert[];
  updatedAt: number;
}

