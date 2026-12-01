export type PageData<T> = { items: T[]; total: number; page: number; size: number };

export type User = {
  id: number;
  type: 'EMPLOYEE' | 'DEPOSITOR';
  email: string;
  roles: string[];
};

export type Sample = {
  accessionCode: string;
  latinName: string;
  localName: string;
  originCountry: string;
  collectionYear: number | null;
  seedQuantity: number | null;
  depositorName: string;
};

export type Country = {
  code: string;
  name: string;
};

export type DepositorStatus =
  | 'NEW_REQUEST' | 'AWAITING_CONTRACT' | 'VERIFICATION'
  | 'CONTRACT_REJECTED' | 'ACTIVE' | 'REJECTED';

export type DepositorApplication = {
  id: number;
  legalName: string;
  countryName: string;
  registrationNumber: string;
  legalAddress: string;
  contactPerson: string;
  contactEmail: string;
  contactPhone: string | null;
  status: DepositorStatus;
  rejectionReason: string | null;
  contract: { number: string } | null;
};

export type Species = {
  id: number;
  latinName: string;
  localName: string;
};

export type SamplePassport = {
  speciesId: number;
  originCountryCode: string;
  collectionYear: number;
  seedQuantity: number;
  note: string;
};

export type BatchData = {
  desiredShipmentDate: string;
  boxes: { samples: SamplePassport[] }[];
};

export type Batch = {
  id: number;
  number: string;
  status: 'FORMED' | 'CONFIRMED' | 'REJECTED' | 'IN_TRANSIT' | 'ARRIVED' | 'INSPECTION' | 'PLACED' | 'PARTIALLY_PLACED' | 'WRITTEN_OFF';
  desiredShipmentDate: string;
  trackingNumber: string | null;
  boxCount: number;
  rejectionReason: string | null;
  boxes: {
    id: number;
    seqNo: number;
    barcode: string | null;
    samples: (Omit<SamplePassport, 'note'> & {
      id: number;
      accessionCode: string;
      latinName: string;
      note: string | null;
    })[];
  }[];
};

export type IntakePlan = {
  id: number;
  chamberId: number;
  chamberCode: string;
  chamberName: string;
  plannedDate: string;
  status: 'PLANNED' | 'COMPLETED' | 'CANCELLED';
};

export type BatchIdentification = {
  batchId: number;
  batchNumber: string;
  depositorName: string;
  currentStatus: Batch['status'];
  boxCount: number;
};

export type StoragePlace = {
  id: number;
  chamberId: number;
  chamberCode: string;
  rackNo: number;
  shelfNo: number;
  rowNo: number;
};

export type Chamber = {
  id: number;
  code: string;
  name: string;
  status: 'ACTIVE' | 'MOTHBALLED';
  freePlaceCount: number;
};

export type AssignedBox = Pick<StoredBox, 'id' | 'seqNo' | 'barcode' | 'status'> & {
  batchNumber: string;
  batchStatus: Batch['status'];
  depositorName: string;
};

export type MappedPlace = Pick<StoragePlace, 'id' | 'rackNo' | 'shelfNo' | 'rowNo'> & {
  serviceable: boolean;
  occupancy: 'FREE' | 'RESERVED' | 'OCCUPIED';
  available: boolean;
  box: AssignedBox | null;
};

export type ChamberMap = Pick<Chamber, 'code' | 'name' | 'status'> & {
  chamberId: number;
  summary: { total: number; available: number; reserved: number; occupied: number; unserviceable: number };
  places: MappedPlace[];
};

export type StoredBox = {
  id: number;
  seqNo: number;
  barcode: string | null;
  status: 'FORMED' | 'AWAITING_PLACEMENT' | 'PLACED' | 'WRITTEN_OFF' | 'WITHDRAWN';
  writeOffReason: string | null;
  storagePlace: StoragePlace | null;
};

export type IntakeSession = {
  batchStatus: Batch['status'];
  chamberId: number;
  plannedDate: string;
  status: IntakePlan['status'];
  boxes: StoredBox[];
};
