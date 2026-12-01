type Label = readonly [string, string];
type CellFormat = 'time' | 'percent' | 'value-label' | 'batch' | 'details';
export type Column = readonly [field: string, label: Label, format?: CellFormat];
type Filter = readonly [field: string, label: Label, kind: 'id' | 'text' | 'select', maxLength?: number];
type ReportDefinition = {
  title: Label;
  period: 'required' | 'optional' | 'none';
  filters: Filter[];
  columns: Column[];
};

const chamber: Filter = ['chamberId', ['Камера', 'Chamber'], 'select'];
const depositor: Filter = ['depositorId', ['Депозитор', 'Depositor'], 'select'];
const batch: Filter = ['batchId', ['ID партии', 'Batch ID'], 'id'];
const batchNumber: Column = ['batchNumber', ['Партия', 'Batch'], 'batch'];
const depositorName: Column = ['depositorName', ['Депозитор', 'Depositor']];
const boxes: Column = ['boxCount', ['Коробок', 'Boxes']];

export const reports = {
  occupancy: {
    title: ['Занятость мест', 'Occupancy'], period: 'none', filters: [chamber],
    columns: [
      ['code', ['Код', 'Code']], ['name', ['Камера', 'Chamber']], ['status', ['Статус', 'Status'], 'value-label'],
      ['total', ['Всего', 'Total']], ['free', ['Свободно', 'Free']], ['reserved', ['Резерв', 'Reserved']],
      ['occupied', ['Занято', 'Occupied']], ['unserviceable', ['Неисправно', 'Out of service']],
      ['available', ['Доступно', 'Available']], ['occupiedPercent', ['Заполнено', 'Occupied'], 'percent'],
      ['assignedPercent', ['Занято с резервом', 'With reservations'], 'percent'],
    ],
  },
  depositors: {
    title: ['Активные депозиторы', 'Active depositors'], period: 'optional',
    filters: [depositor, ['countryCode', ['Страна', 'Country'], 'select']],
    columns: [
      ['legalName', ['Организация', 'Organization']], ['countryCode', ['Страна', 'Country']],
      ['activatedAt', ['Активирован', 'Activated'], 'time'], ['contractNumber', ['Договор', 'Agreement']],
      ['validFrom', ['Действует с', 'Valid from']], ['validTo', ['Действует по', 'Valid to']],
      ['batchCount', ['Партий', 'Batches']], ['reservedBoxes', ['Резерв коробок', 'Reserved boxes']],
      ['placedBoxes', ['Размещено коробок', 'Stored boxes']], ['storedSamples', ['Образцов на хранении', 'Stored samples']],
    ],
  },
  shipments: {
    title: ['Отгрузки', 'Shipments'], period: 'required', filters: [depositor, batch],
    columns: [
      batchNumber, depositorName, ['event', ['Событие', 'Event'], 'value-label'],
      ['occurredAt', ['Дата и время', 'Date and time'], 'time'], boxes, ['source', ['Источник', 'Source'], 'value-label'],
    ],
  },
  withdrawals: {
    title: ['Изъятия', 'Withdrawals'], period: 'required', filters: [depositor, batch],
    columns: [
      batchNumber, depositorName, ['requestId', ['Заявка', 'Request']], ['plannedDate', ['Плановая дата', 'Planned date']],
      ['completedAt', ['Дата выдачи', 'Handover time'], 'time'], boxes,
      ['sampleCount', ['Образцов', 'Samples']], ['seedQuantity', ['Семян', 'Seeds']],
    ],
  },
  'climate-incidents': {
    title: ['Климатические инциденты', 'Climate incidents'], period: 'required', filters: [chamber],
    columns: [
      ['chamberCode', ['Камера', 'Chamber']], ['measuredAt', ['Дата и время', 'Date and time'], 'time'],
      ['parameter', ['Нарушение', 'Violation'], 'value-label'],
      ['temperature', ['Температура, °C', 'Temperature, °C']],
      ['minTemperature', ['Мин., °C', 'Min., °C']], ['maxTemperature', ['Макс., °C', 'Max., °C']],
      ['humidity', ['Влажность, %', 'Humidity, %']], ['minHumidity', ['Мин., %', 'Min., %']],
      ['maxHumidity', ['Макс., %', 'Max., %']],
    ],
  },
  audit: {
    title: ['Журнал аудита', 'Audit log'], period: 'required',
    filters: [
      ['actorType', ['Тип автора', 'Actor type'], 'select'], ['actorId', ['ID автора', 'Actor ID'], 'id'],
      ['action', ['Код действия', 'Action code'], 'text', 80],
      ['entityType', ['Тип объекта', 'Entity type'], 'text', 40], ['entityId', ['ID объекта', 'Entity ID'], 'id'], batch,
    ],
    columns: [
      ['occurredAt', ['Дата и время', 'Date and time'], 'time'], ['actorType', ['Тип автора', 'Actor type'], 'value-label'],
      ['actorId', ['ID автора', 'Actor ID']], ['action', ['Код действия', 'Action code']],
      ['entityType', ['Тип объекта', 'Entity type']], ['entityId', ['ID объекта', 'Entity ID']],
      ['batchId', ['ID партии', 'Batch ID'], 'batch'], ['message', ['Событие', 'Event']],
      ['details', ['Подробности', 'Details'], 'details'],
    ],
  },
} satisfies Record<string, ReportDefinition>;

export const actors: Record<string, Label> = {
  EMPLOYEE: ['Сотрудник', 'Employee'], DEPOSITOR: ['Депозитор', 'Depositor'],
  GUEST: ['Гость', 'Guest'], GATEWAY: ['Шлюз', 'Gateway'], SYSTEM: ['Система', 'System'],
};

export const valueLabels: Record<string, Label> = {
  ...actors,
  ACTIVE: ['Активна', 'Active'], MOTHBALLED: ['Законсервирована', 'Mothballed'],
  IN_TRANSIT: ['В пути', 'In transit'], ARRIVED: ['Прибыла', 'Arrived'],
  AUDIT: ['Аудит', 'Audit'], BATCH: ['Партия', 'Batch'],
  TEMPERATURE: ['Температура', 'Temperature'], HUMIDITY: ['Влажность', 'Humidity'],
  BOTH: ['Температура и влажность', 'Temperature and humidity'],
};
