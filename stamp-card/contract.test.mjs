import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCardQr,cardStatus,groupStamps} from './contract.mjs';
const sample='KBR-CARD:50a9ad1b-6468-4c62-8f7d-b9136a858131';
test('new QR is normalized without changing identity',()=>assert.equal(parseCardQr(sample.toUpperCase()),sample));
test('rejects auth IDs, phone numbers and malformed QR',()=>{
 for(const input of ['KBR-CUSTOMER:'+sample.slice(9),'09171234567',sample+'x',null,'https://example.com/'+sample]) assert.equal(parseCardQr(input),null);
});
test('nine paid stamps unlock one reward',()=>assert.deepEqual(groupStamps(9),{ready:1,remaining:0}));
test('excess carries over',()=>assert.deepEqual(groupStamps(20),{ready:2,remaining:2}));
test('rejects invalid stamp numbers',()=>{for(const x of [-1,1.5,NaN])assert.throws(()=>groupStamps(x))});
test('card expires at exact expiry even if completed',()=>{
 const card={stamps:9,expiresAt:'2027-06-21T03:00:00Z'};
 assert.equal(cardStatus(card,Date.parse(card.expiresAt)-1),'ready');
 assert.equal(cardStatus(card,Date.parse(card.expiresAt)),'expired');
});
test('partial card and redeemed card status',()=>{
 const card={stamps:8,expiresAt:'2027-06-21T03:00:00Z'};
 assert.equal(cardStatus(card,0),'collecting');
 assert.equal(cardStatus({...card,redeemedAt:'2027-05-01'},0),'redeemed');
});
