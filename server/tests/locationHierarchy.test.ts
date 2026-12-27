import { describe, expect, it } from 'vitest';
import { toPlace } from '../src/routes/location';

describe('Location administrative hierarchy (toPlace)', () => {
  it('maps Mohanlalganj (tehsil) under Lucknow (district), Uttar Pradesh', () => {
    const item = {
      lat: '26.7',
      lon: '80.9',
      display_name: 'Mohanlalganj, Lucknow, Uttar Pradesh, India',
      address: {
        state: 'Uttar Pradesh',
        state_district: 'Lucknow',
        county: 'Mohanlalganj',
        village: 'Some Village',
        postcode: '227125',
      },
    };
    const place = toPlace(item);
    expect(place.state).toBe('Uttar Pradesh');
    expect(place.district).toBe('Lucknow');
    expect(place.tehsil).toBe('Mohanlalganj');
    expect(place.pincode).toBe('227125');
    expect(place.district).not.toBe('Mohanlalganj');
  });

  it('handles a typical Bengaluru urban address', () => {
    const item = {
      lat: '12.9784',
      lon: '77.6408',
      display_name: 'Indiranagar, Bengaluru, Karnataka, India',
      address: {
        state: 'Karnataka',
        state_district: 'Bengaluru Urban',
        suburb: 'Indiranagar',
        city: 'Bengaluru',
        postcode: '560038',
      },
    };
    const place = toPlace(item);
    expect(place.state).toBe('Karnataka');
    expect(place.district).toBe('Bengaluru Urban');
    expect(place.area).toBe('Indiranagar');
    expect(place.pincode).toBe('560038');
    expect(place.tehsil).toBe('');
  });

  it('handles an address where county is the only district-level unit', () => {
    const item = {
      lat: '51.5',
      lon: '-0.1',
      display_name: 'Westminster, London, England',
      address: {
        state: 'England',
        county: 'Greater London',
        suburb: 'Westminster',
        postcode: 'SW1A',
      },
    };
    const place = toPlace(item);
    expect(place.state).toBe('England');
    // county becomes district when no state_district/district present
    expect(place.district).toBe('Greater London');
    expect(place.tehsil).toBe('');
    expect(place.area).toBe('Westminster');
  });

  it('handles a rural village address with no district field', () => {
    const item = {
      lat: '25.0',
      lon: '82.0',
      display_name: 'Some Village, Mirzapur, Uttar Pradesh, India',
      address: {
        state: 'Uttar Pradesh',
        state_district: 'Mirzapur',
        village: 'Some Village',
        postcode: '231001',
      },
    };
    const place = toPlace(item);
    expect(place.state).toBe('Uttar Pradesh');
    expect(place.district).toBe('Mirzapur');
    expect(place.area).toBe('Some Village');
    expect(place.pincode).toBe('231001');
  });

  it('handles a tehsil-only county without state_district (falls back to county as district)', () => {
    const item = {
      lat: '26.0',
      lon: '81.0',
      display_name: 'Tehsil, District, State',
      address: {
        state: 'Uttar Pradesh',
        county: 'Some Tehsil',
        village: 'Some Village',
        postcode: '226001',
      },
    };
    const place = toPlace(item);
    expect(place.state).toBe('Uttar Pradesh');
    expect(place.district).toBe('Some Tehsil');
    expect(place.tehsil).toBe('');
    expect(place.area).toBe('Some Village');
  });

  it('does not mislabel city as district when state_district is present', () => {
    const item = {
      lat: '28.6',
      lon: '77.2',
      display_name: 'New Delhi, Delhi, India',
      address: {
        state: 'Delhi',
        state_district: 'New Delhi',
        city: 'New Delhi',
        suburb: 'Connaught Place',
        postcode: '110001',
      },
    };
    const place = toPlace(item);
    expect(place.district).toBe('New Delhi');
    expect(place.area).toBe('Connaught Place');
  });

  it('returns empty strings for missing fields gracefully', () => {
    const item = { lat: '0', lon: '0', address: {} };
    const place = toPlace(item);
    expect(place.state).toBe('');
    expect(place.district).toBe('');
    expect(place.tehsil).toBe('');
    expect(place.area).toBe('');
    expect(place.pincode).toBe('');
  });

  it('handles tehsil distinct from district (Lucknow/Sarojini Nagar style)', () => {
    const item = {
      lat: '26.8',
      lon: '80.95',
      display_name: 'Sarojini Nagar, Lucknow, Uttar Pradesh, India',
      address: {
        state: 'Uttar Pradesh',
        state_district: 'Lucknow',
        county: 'Sarojini Nagar',
        suburb: 'Alambagh',
        postcode: '226005',
      },
    };
    const place = toPlace(item);
    expect(place.state).toBe('Uttar Pradesh');
    expect(place.district).toBe('Lucknow');
    expect(place.tehsil).toBe('Sarojini Nagar');
    expect(place.area).toBe('Alambagh');
  });
});
