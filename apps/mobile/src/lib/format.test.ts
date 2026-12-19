import { displayPhone, distanceMeters, pkMobile, rupees, rupeesShort } from './format';

describe('format', () => {
  it('formats paisa as rupees', () => {
    expect(rupees(1_500_000)).toBe('15,000');
    expect(rupeesShort(1_500_000)).toBe('15k');
    expect(rupeesShort(750_000)).toBe('7.5k');
    expect(rupeesShort(50_000)).toBe('500');
  });

  it('reads Pakistani mobile numbers typed after +92', () => {
    expect(pkMobile('300 1234567')).toBe('+923001234567');
    expect(pkMobile('03001234567')).toBe('+923001234567');
    expect(pkMobile('4235551234')).toBeNull();
    expect(pkMobile('300123')).toBeNull();
    expect(displayPhone('+923001234567')).toBe('+92 300 1234567');
  });

  it('measures distance', () => {
    const d = distanceMeters({ lat: 31.47, lng: 74.41 }, { lat: 31.48, lng: 74.41 });
    expect(Math.round(d / 100)).toBe(11);
  });
});
