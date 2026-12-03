// Shared by the export page (column picker) and the CSV route handler.
// Keys map to SELECT aliases in the route handler's query.

export interface ExportColumn {
  key: string;
  label: string;
  defaultOn: boolean;
}

export const EXPORT_COLUMNS: ExportColumn[] = [
  { key: "employee_id", label: "Employee ID", defaultOn: true },
  { key: "prefix_th", label: "Prefix (TH)", defaultOn: true },
  { key: "first_name", label: "Name (TH)", defaultOn: true },
  { key: "last_name", label: "Lastname (TH)", defaultOn: true },
  { key: "prefix_en", label: "Prefix (EN)", defaultOn: false },
  { key: "first_name_en", label: "Name (EN)", defaultOn: false },
  { key: "last_name_en", label: "Lastname (EN)", defaultOn: false },
  { key: "phone", label: "Phone", defaultOn: true },
  { key: "email", label: "Email", defaultOn: false },
  { key: "gender", label: "Gender", defaultOn: false },
  { key: "date_of_birth", label: "Date of Birth", defaultOn: false },
  { key: "national_id", label: "National ID", defaultOn: false },
  { key: "sales_area_name", label: "Sales Area", defaultOn: true },
  { key: "department_name", label: "Department", defaultOn: true },
  { key: "position_name", label: "Position", defaultOn: true },
  { key: "manager_name", label: "Manager", defaultOn: false },
  { key: "start_date", label: "Start Date", defaultOn: false },
  { key: "resigned_at", label: "Resigned Date", defaultOn: false },
  { key: "status", label: "Status", defaultOn: false },
];
