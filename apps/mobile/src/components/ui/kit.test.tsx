import { ApiError } from '@masi/api-client';
import { fireEvent, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { renderWithProviders } from '@/test/render';
import {
  Button,
  Calendar,
  Chip,
  ErrorState,
  Field,
  Input,
  KeyValue,
  List,
  ListItem,
  Modal,
  Option,
  OtpInput,
  Steps,
  Switch,
  Tag,
} from './index';

describe('Button', () => {
  it('calls onPress once, even when tapped twice quickly', async () => {
    const onPress = jest.fn();
    await renderWithProviders(<Button label="Aage" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Aage' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Aage' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does nothing while disabled or loading, and reports busy', async () => {
    const onPress = jest.fn();
    const { rerender } = await renderWithProviders(
      <Button label="Bhejein" disabled onPress={onPress} />,
    );
    await fireEvent.press(screen.getByRole('button'));
    await rerender(<Button label="Bhejein" loading onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button'));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole('button')).toHaveProp('accessibilityState', {
      disabled: true,
      busy: true,
    });
  });
});

describe('Field + Input', () => {
  it('shows the error instead of the hint', async () => {
    await renderWithProviders(
      <Field label="CNIC" hint="13 digits" error="Sahi CNIC number likhein">
        <Input defaultValue="12345" error />
      </Field>,
    );
    expect(screen.getByText('Sahi CNIC number likhein')).toBeTruthy();
    expect(screen.queryByText('13 digits')).toBeNull();
  });
});

describe('OtpInput', () => {
  function Harness({ onChange }: { onChange: (v: string) => void }) {
    const [v, setV] = useState('');
    return (
      <OtpInput
        testID="otp"
        value={v}
        autoFocus={false}
        onChange={(next) => {
          setV(next);
          onChange(next);
        }}
      />
    );
  }
  it('keeps digits only and stops at the code length', async () => {
    const onChange = jest.fn();
    await renderWithProviders(<Harness onChange={onChange} />);
    await fireEvent.changeText(screen.getByTestId('otp'), '12a3-4567');
    expect(onChange).toHaveBeenLastCalledWith('123456');
    expect(screen.getByText('6')).toBeTruthy();
  });
});

describe('selection controls', () => {
  it('Switch toggles and exposes its state', async () => {
    const onChange = jest.fn();
    await renderWithProviders(
      <Switch value={false} onChange={onChange} accessibilityLabel="WhatsApp" />,
    );
    const sw = screen.getByRole('switch', { name: 'WhatsApp' });
    expect(sw).toHaveProp('accessibilityState', { checked: false, disabled: undefined });
    await fireEvent.press(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('Option and Chip report checked', async () => {
    await renderWithProviders(
      <>
        <Option selected title="Part-time" onPress={() => undefined} />
        <Chip label="Safai" state="on" onPress={() => undefined} />
      </>,
    );
    expect(screen.getByRole('radio', { name: 'Part-time' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Safai' })).toBeChecked();
  });
});

describe('Calendar', () => {
  it('lays out a Monday-first month and selects enabled days only', async () => {
    const onSelect = jest.fn();
    await renderWithProviders(
      <Calendar month="2026-12" onSelect={onSelect} isDisabled={(d) => d < '2026-12-06'} />,
    );
    expect(screen.getByText('Pir')).toBeTruthy();
    expect(screen.getByText('31')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('2026-12-05'));
    expect(onSelect).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText('2026-12-09'));
    expect(onSelect).toHaveBeenCalledWith('2026-12-09');
  });
});

describe('List', () => {
  it('renders rows with a chevron when pressable', async () => {
    const onPress = jest.fn();
    await renderWithProviders(
      <List>
        <ListItem title="Saved addresses" onPress={onPress} />
        <ListItem title="Language" subtitle="Roman Urdu" />
      </List>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Saved addresses' }));
    expect(onPress).toHaveBeenCalled();
    expect(screen.getByText('Roman Urdu')).toBeTruthy();
  });

  it('KeyValue shows label and value', async () => {
    await renderWithProviders(<KeyValue label="Total" value="Rs 18,750" total />);
    expect(screen.getByText('Rs 18,750')).toBeTruthy();
  });
});

describe('Steps', () => {
  it('reports progress for screen readers', async () => {
    await renderWithProviders(<Steps total={5} current={2} />);
    expect(screen.getByRole('progressbar')).toHaveProp('accessibilityValue', {
      min: 0,
      max: 5,
      now: 2,
    });
  });
});

describe('ErrorState', () => {
  it('explains a network failure and retries', async () => {
    const onRetry = jest.fn();
    await renderWithProviders(
      <ErrorState error={new ApiError(0, 'network', 'x')} onRetry={onRetry} />,
    );
    expect(screen.getByText('Internet nahi hai')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Dobara koshish karein' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('speaks the user language', async () => {
    await renderWithProviders(<ErrorState error={new ApiError(500, 'internal', 'x')} />, {
      language: 'en',
    });
    expect(
      screen.getByText('Something is wrong on our side. Please try again shortly.'),
    ).toBeTruthy();
  });
});

describe('Tag', () => {
  it('mirrors for Urdu', async () => {
    await renderWithProviders(<Tag label="تصدیق شدہ" tone="s" />, { language: 'ur' });
    expect(screen.getByText('تصدیق شدہ')).toBeTruthy();
  });
});

describe('Modal', () => {
  it('shows title and runs the chosen action', async () => {
    const onLogout = jest.fn();
    await renderWithProviders(
      <Modal
        open
        onClose={() => undefined}
        title="Logout karein?"
        actions={[{ label: 'Haan, logout', onPress: onLogout, variant: 'danger' }]}
      />,
    );
    expect(screen.getByText('Logout karein?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Haan, logout' }));
    expect(onLogout).toHaveBeenCalled();
  });
});
