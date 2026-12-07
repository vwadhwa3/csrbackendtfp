// Read-only views of the applications on a CSR's own cases.
const { getPool } = require("../config/db");
const { HttpError } = require("./csr.service");

// vac_password is deliberately never selected.
const APPLICATION_SELECT = `
  SELECT a.application_id, a.case_id, a.applicant_id,
         a.status_id, st.label AS status_label,
         concat_ws(' ', ap.first_name, ap.surname) AS applicant_name,
         concat_ws(' ', ld.first_name, ld.surname) AS lead_name,
         a.vac_alias,
         a.appointment_date, a.appointment_location, a.appointment_status,
         f.form_id, f.status AS form_status, f.submitted_at AS form_submitted_at
    FROM b_applications a
    JOIN b_case c ON c.case_id = a.case_id
LEFT JOIN app_status st ON st.status_id = a.status_id
LEFT JOIN b_contact ap ON ap.contact_id = a.applicant_id
LEFT JOIN b_contact ld ON ld.contact_id = c.lead_contact_id
LEFT JOIN application_form f ON f.application_id = a.application_id AND f.discontinued_at IS NULL
   WHERE c.assigned_csr_user_id = $1
     AND a.discontinued_at IS NULL`;

// Information Form sections: response key -> table (all keyed by form_id).
const FORM_SECTIONS = {
  address: "address_info",
  travel: "travel_info",
  occupation: "occupation_info",
  financing: "financing_info",
  residencePermit: "residence_permit",
  visaHistory: "visa_history",
  appointmentPreference: "appointment_pref",
  questions: "question_set",
  other: "other_info",
};

// Bookkeeping columns the review screen does not need.
const HIDDEN_COLUMNS = `ARRAY['form_id','valid_from_date','valid_to_date','created_by',
  'creation_timestamp','updated_by','updation_timestamp','discontinued_by','discontinued_at']`;

// One query for every section. to_jsonb keeps DATE values as YYYY-MM-DD.
// Table names come only from the constant above, never from the request.
const FORM_SQL = `SELECT ${Object.entries(FORM_SECTIONS)
  .map(
    ([key, table]) =>
      `(SELECT coalesce(jsonb_agg(to_jsonb(x) - ${HIDDEN_COLUMNS}), '[]'::jsonb)
          FROM ${table} x
         WHERE x.form_id = $1 AND x.discontinued_at IS NULL) AS "${key}"`,
  )
  .join(",\n")}`;

const listMyApplicationsService = async (csrUserId, { caseId }) => {
  const params = [csrUserId];
  let caseFilter = "";
  if (caseId !== undefined) {
    params.push(caseId);
    caseFilter = `AND a.case_id = $${params.length}`;
  }

  const result = await getPool().query(
    `${APPLICATION_SELECT} ${caseFilter} ORDER BY a.case_id, a.application_id`,
    params,
  );
  return result.rows;
};

// One application with the applicant's details and submitted Information Form.
const getMyApplicationService = async (csrUserId, applicationId) => {
  const pool = getPool();

  const result = await pool.query(`${APPLICATION_SELECT} AND a.application_id = $2`, [
    csrUserId,
    applicationId,
  ]);
  const application = result.rows[0];
  if (!application) {
    // Same answer whether it doesn't exist or belongs to another CSR.
    throw new HttpError(404, "APPLICATION_NOT_FOUND", "Application not found");
  }

  const contact = await pool.query(
    `SELECT first_name, surname, surname_at_birth, previous_name,
            date_of_birth::text AS date_of_birth,
            email, phone_number, whatsapp_number,
            travel_document_type, travel_document_number,
            issue_date::text AS issue_date, expiry_date::text AS expiry_date
       FROM b_contact
      WHERE contact_id = $1`,
    [application.applicant_id],
  );

  let form = null;
  if (application.form_id) {
    const sections = await pool.query(FORM_SQL, [application.form_id]);
    form = sections.rows[0];
  }

  return { ...application, applicant: contact.rows[0] || null, informationForm: form };
};

module.exports = { listMyApplicationsService, getMyApplicationService };
