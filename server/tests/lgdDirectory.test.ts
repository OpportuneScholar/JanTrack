import { describe, expect, it } from 'vitest';
import { parseLgdSubdistrictCsv } from '../src/services/lgdDirectory';

describe('LGD sub-district CSV parser', () => {
  it('reads official OGD headers and preserves quoted commas in names', () => {
    const csv = [
      'S.No.,State Code,State Name (In English),State Name (In Local),State Census 2011 Code,District Code,District Name (In English),District Name (In Local),District Census 2011 Code,Sub-District Code,Sub-District Version,Sub-District Name (In English),Sub-District Name (In Local),Sub-District Census 2011 Code',
      '1,9,Uttar Pradesh,उत्तर प्रदेश,09,151,"Jaipur, Rural",JAIPUR,157,1234,1,"Sadar, Lucknow",सदर,01234',
    ].join('\n');

    expect(parseLgdSubdistrictCsv(csv, 1)).toEqual([
      {
        lgdCode: '1234',
        name: 'Sadar, Lucknow',
        district: 'Jaipur, Rural',
        state: 'Uttar Pradesh',
      },
    ]);
  });

  it('accepts alternate headers used by LGD download exports', () => {
    const csv = [
      'State Name, District Name, Sub-District Code, Sub-District Name',
      'Uttar Pradesh, Kanpur Nagar, 9991, Kanpur Sadar',
    ].join('\n');

    expect(parseLgdSubdistrictCsv(csv, 1)[0]).toEqual({
      lgdCode: '9991',
      name: 'Kanpur Sadar',
      district: 'Kanpur Nagar',
      state: 'Uttar Pradesh',
    });
  });

  it('rejects an HTML error response instead of importing it as directory data', () => {
    expect(() => parseLgdSubdistrictCsv('<html><body>Access denied</body></html>', 1)).toThrow(/HTML/i);
  });

  it('rejects incomplete downloads before any database write can occur', () => {
    const csv = [
      'State Name, District Name, Sub-District Code, Sub-District Name',
      'Uttar Pradesh, Lucknow, 9991, Lucknow Sadar',
    ].join('\n');

    expect(() => parseLgdSubdistrictCsv(csv, 5000)).toThrow(/expected at least 5000/i);
  });
});
