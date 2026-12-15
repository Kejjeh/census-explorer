'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { searchKey, matchesHospital } = require('../../web/hospital-home.js');
const { parseHospitalRoute } = require('../../web/hospitals.js');

test('hospital finder supports names, reordered location terms, and exact padded facility IDs', () => {
  const row = searchKey("St. Mary's Hôpital Rochester Monroe County PFI 818");
  for (const value of ['st mary’s', 'hopital', 'monroe rochester', '00818']) {
    assert.equal(matchesHospital(searchKey(value), row, '818'), true);
  }
  for (const value of ['18', 'erie', 'marys albany']) {
    assert.equal(matchesHospital(searchKey(value), row, '818'), false);
  }
});

test('map and individual hospital links remain separate entry points', () => {
  assert.deepEqual(parseHospitalRoute('#hospitals/map'), { map: true });
  assert.deepEqual(parseHospitalRoute('#hospitals/site/818'), { site: '818' });
  assert.deepEqual(parseHospitalRoute('#hospitals'), { site: null });
});
