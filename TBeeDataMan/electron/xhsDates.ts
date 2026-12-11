function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function beijingIso(value: Date | number = new Date()): string {
  const millis = typeof value === 'number' ? value : value.getTime();
  return new Date(millis + 8 * 3600000).toISOString().slice(0, 19);
}

export interface DateEvidence {
  publish_date?: string;
  publish_time_start?: string;
  publish_time_end?: string;
  publish_label?: string;
}

export function parseXhsDateLabel(label: string, observed: Date = new Date()): DateEvidence | null {
  const text = String(label || '').trim().replace(/^(发布于|发表于|发布)\s*/, '');
  if (!text) return null;
  const day = new Date(observed);
  day.setHours(0, 0, 0, 0);
  let target: Date | null = null;

  if (text === '今天') target = new Date(day);
  else if (text === '昨天') target = new Date(day.getTime() - 86400000);
  else if (text === '前天') target = new Date(day.getTime() - 2 * 86400000);
  else {
    const relative = text.match(/^(\d{1,3})(天|周)前$/);
    if (relative) {
      const amount = Number(relative[1]) * (relative[2] === '周' ? 7 : 1);
      target = new Date(day.getTime() - amount * 86400000);
    }
  }

  if (!target) {
    const absolute = text.match(/^(?:(\d{4})[-/.年])?(\d{1,2})[-/.月](\d{1,2})日?$/);
    if (absolute) {
      const year = absolute[1] ? Number(absolute[1]) : observed.getFullYear();
      target = new Date(year, Number(absolute[2]) - 1, Number(absolute[3]));
      if (!absolute[1] && target > observed) target.setFullYear(year - 1);
    }
  }

  if (target) {
    const end = new Date(target);
    end.setHours(23, 59, 59, 0);
    if (end > observed) end.setTime(observed.getTime());
    return {
      publish_date: `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}`,
      publish_time_start: `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T00:00:00`,
      publish_time_end: `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}:${pad(end.getSeconds())}`,
      publish_label: text,
    };
  }

  if (text === '刚刚') {
    return {
      publish_time_start: beijingIso(observed.getTime() - 60000),
      publish_time_end: beijingIso(observed),
      publish_label: text,
    };
  }
  const short = text.match(/^(\d{1,3})(分钟|小时)前$/);
  if (short) {
    const unit = short[2] === '小时' ? 3600000 : 60000;
    const amount = Number(short[1]) * unit;
    return {
      publish_time_start: beijingIso(observed.getTime() - amount - unit),
      publish_time_end: beijingIso(observed.getTime() - amount),
      publish_label: text,
    };
  }
  return null;
}

export function toInt(value: unknown): number {
  if (typeof value === 'number') return Math.floor(value);
  const text = String(value || '').replace(/万/g, '0000').replace(/\+/g, '');
  const digits = text.replace(/[^0-9]/g, '');
  return digits ? Number(digits) : 0;
}
