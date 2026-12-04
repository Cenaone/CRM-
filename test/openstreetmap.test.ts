import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildOsmQuery, parseOsmResults, searchOpenStreetMap } from '../api/_openstreetmap.js';

describe('OpenStreetMap search', () => {
  it('restricts city and category, bounds output and rejects oversized input', () => {
    const query = buildOsmQuery('Clínica Odontológica', 'São Paulo, SP', 999);
    assert.ok(query.includes('BR-SP'));
    assert.ok(query.includes('[\"name\"=\"São Paulo\"]'));
    assert.ok(!query.includes('name\"~\"^'));
    assert.ok(query.includes('"amenity"="dentist"'));
    assert.ok(query.includes('out center 20'));
    assert.throws(() => buildOsmQuery('a'.repeat(101), 'Rio de Janeiro, RJ', 10));
    const hostile = buildOsmQuery('x"];out;', 'Rio";out;, RJ', 5);
    assert.ok(hostile.includes('\\"'));
  });
  it('preserves real contacts and leaves absent fields empty, sanitizes links and deduplicates', () => {
    const entry = { type: 'node', id: 12, lat: -22.9, lon: -43.1, tags: { name: 'Clínica real', website: 'javascript:alert(1)', 'contact:instagram': 'https://www.instagram.com/clinic.real/' } };
    const rows = parseOsmResults([entry,entry,{...entry,id:13,lat:999}], 'Odonto', 'Rio de Janeiro, RJ');
    assert.equal(rows.length,1); assert.equal(rows[0].phone,''); assert.equal(rows[0].rating,undefined);
    assert.equal(rows[0].socialHandle,'@clinic.real');
    assert.ok(!rows[0].website.includes('javascript:'));
    assert.equal(rows[0].googleMapsUrl,'https://www.openstreetmap.org/node/12');
  });
  it('calls only Overpass and reuses successful results without AI or Google APIs', async () => {
    let calls = 0;
    const fakeFetch = async (url: any, options: any) => {
      calls++; if (calls === 1) return new Response('Unavailable', {status:503});
      assert.ok(String(url).startsWith('https://overpass-api.de/api/interpreter?data='));
      assert.ok(options.headers['User-Agent'].includes('adleadcrm.vercel.app'));
      return new Response(JSON.stringify({ elements: [{ type:'node', id:23, lat:-22.9, lon:-43.1, tags:{name:'Empresa real'} }] }), { status:200 });
    };
    const first = await searchOpenStreetMap('Padaria','Niterói, RJ',5,fakeFetch as typeof fetch);
    const second = await searchOpenStreetMap('Padaria','Niterói, RJ',5,fakeFetch as typeof fetch);
    assert.equal(calls,2); assert.deepEqual(first,second);
  });
  it('supports interactive circle and bounding-box map searches with size limits', () => {
    const circleQuery = buildOsmQuery('Clínica Odontológica', '', 12, {
      type: 'circle',
      lat: -23.5505,
      lng: -46.6333,
      radiusMeters: 3000,
    });
    assert.ok(circleQuery.includes('nwr(around:3000,-23.550500,-46.633300)'));
    assert.ok(circleQuery.includes('"amenity"="dentist"'));
    assert.ok(circleQuery.includes('out center 12'));

    const boundsQuery = buildOsmQuery('Academia', '', 15, {
      type: 'bounds',
      south: -23.6,
      west: -46.7,
      north: -23.5,
      east: -46.6,
    });
    assert.ok(boundsQuery.includes('nwr(-23.600000,-46.700000,-23.500000,-46.600000)'));
    assert.ok(boundsQuery.includes('"leisure"="fitness_centre"'));

    assert.throws(() =>
      buildOsmQuery('Academia', '', 15, {
        type: 'bounds',
        south: -25,
        west: -48,
        north: -22,
        east: -44,
      })
    );
  });
});
