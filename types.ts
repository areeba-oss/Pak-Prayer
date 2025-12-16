export interface PrayerTime {
  name: string;
  time: string; // HH:mm format (24h)
  dateObj?: Date;
  isNext?: boolean;
}

export interface PrayerResponse {
  code: number;
  status: string;
  data: {
    timings: {
      [key: string]: string;
    };
    date: {
      readable: string;
      meta: {
        timezone: string;
      }
    };
    meta: {
      latitude: number;
      longitude: number;
      timezone: string;
    }
  };
}

export interface City {
  name: string;
  lat: number;
  lng: number;
}

export const PAKISTAN_CITIES: City[] = [
  { name: 'Islamabad', lat: 33.6844, lng: 73.0479 },
  { name: 'Karachi', lat: 24.8607, lng: 67.0011 },
  { name: 'Lahore', lat: 31.5204, lng: 74.3587 },
  { name: 'Peshawar', lat: 34.0151, lng: 71.5249 },
  { name: 'Quetta', lat: 30.1798, lng: 66.9750 },
  { name: 'Multan', lat: 30.1575, lng: 71.5249 },
  { name: 'Faisalabad', lat: 31.4504, lng: 73.1350 },
];
