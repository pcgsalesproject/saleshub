-- Allow phone number changes in the employee change history.
ALTER TABLE employee_change_history DROP CONSTRAINT IF EXISTS employee_change_history_change_type_check;
ALTER TABLE employee_change_history
  ADD CONSTRAINT employee_change_history_change_type_check
  CHECK (change_type IN ('department_transfer', 'sales_area_transfer', 'position_adjustment', 'phone_change'));
