import XLSX from 'xlsx';
import { closePool, fetchAttendanceExportRows } from '../server/db.js';
import { buildAttendanceReport, BIOMETRIC_DEVICES } from '../server/attendance.js';
import { formatTime } from '../src/attendanceUi.js';

function reportDate(value) {
  if (value) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value
    ) {
      throw new Error('Date must be a valid YYYY-MM-DD value.');
    }

    return value;
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const today = Object.fromEntries(
    parts.map(({ type, value: part }) => [type, part])
  );

  return new Date(
    Date.UTC(
      Number(today.year),
      Number(today.month) - 1,
      Number(today.day) - 1
    )
  ).toISOString().slice(0, 10);
}

async function graphRequest(url, options = {}) {
  const response = await fetch(url, options);

  if (!response.ok) {
    throw new Error(
      `SharePoint request failed (${response.status}): ${await response.text()}`
    );
  }

  return response.json();
}

async function uploadToSharePoint(filename, content) {
  const {
    SHAREPOINT_TENANT_ID: tenant,
    SHAREPOINT_CLIENT_ID: clientId,
    SHAREPOINT_CLIENT_SECRET: clientSecret,
  } = process.env;

  if (!tenant || !clientId || !clientSecret) {
    throw new Error(
      'Set SHAREPOINT_TENANT_ID, SHAREPOINT_CLIENT_ID, and SHAREPOINT_CLIENT_SECRET in .env.'
    );
  }

  const tokenResult = await graphRequest(
    `https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'client_credentials',
        scope: 'https://graph.microsoft.com/.default',
      }),
    }
  );

  const headers = {
    authorization: `Bearer ${tokenResult.access_token}`,
  };

  const site = await graphRequest(
    'https://graph.microsoft.com/v1.0/sites/techcarrotae.sharepoint.com:/sites/TIPDev',
    { headers }
  );

  const drives = await graphRequest(
    `https://graph.microsoft.com/v1.0/sites/${site.id}/drives`,
    { headers }
  );

  const drive = drives.value.find(
    ({ name }) => name === 'AttendanceFiles'
  );

  if (!drive) {
    throw new Error(
      'SharePoint document library AttendanceFiles was not found in TIPDev.'
    );
  }

  const upload = await fetch(
    `https://graph.microsoft.com/v1.0/drives/${drive.id}/root:/${encodeURIComponent(filename)}:/content`,
    {
      method: 'PUT',
      headers: {
        ...headers,
        'content-type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
      body: content,
    }
  );

  if (!upload.ok) {
    throw new Error(
      `SharePoint upload failed (${upload.status}): ${await upload.text()}`
    );
  }

  return upload.json();
}

const startDate = reportDate(process.argv[2]);

const endDate = process.argv[3]
  ? reportDate(process.argv[3])
  : startDate;

if (endDate < startDate) {
  throw new Error('End date must be on or after the start date.');
}

const filename = `attendance-${startDate}-to-${endDate}.xlsx`;

try {
  const rows = await fetchAttendanceExportRows(startDate, endDate);

  // No attendance records: skip export without throwing an error.
  if (!rows.length) {
    console.log(
      `No attendance records found from ${startDate} through ${endDate}. Export skipped successfully.`
    );
  } else {
    const deviceByMid = new Map(
      BIOMETRIC_DEVICES.map((device) => [
        String(device.mid),
        device,
      ])
    );

    const report = buildAttendanceReport(
      rows.map((row) => ({
        userId: row.userId,
        employee: row.employee,
        location: deviceByMid.get(String(row.firstMID))?.location,
        firstIn: row.firstIn,
        lastEvent: row.lastOut,
        workTime: row.workTime,
      }))
    ).rows;

    const worksheet = XLSX.utils.json_to_sheet(
      report.map((row) => ({
        Employee: row.employee,
        'Employee ID': row.userId,
        Date: row.date,
        Location: row.location,
        'First in': row.firstIn ? formatTime(row.firstIn) : '',
        'Last out': row.lastOut ? formatTime(row.lastOut) : '',
        'Late Arrival Status': row.late ? 'Y' : '',
        'Early Departure Status': row.early ? 'Y' : '',
        'Under Hours': row.underEight ? 'Y' : '',
      }))
    );

    worksheet['!cols'] = [
      { wch: 26 },
      { wch: 16 },
      { wch: 16 },
      { wch: 22 },
      { wch: 12 },
      { wch: 21 },
      { wch: 21 },
      { wch: 24 },
      { wch: 12 },
    ];

    for (let row = 1; row <= report.length; row += 1) {
      worksheet[`C${row + 1}`].t = 'd';
      worksheet[`C${row + 1}`].z = 'yyyy-mm-dd';
      worksheet[`C${row + 1}`].v = new Date(
        `${report[row - 1].date}T00:00:00.000Z`
      );
    }

    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      'Attendance'
    );

    const content = XLSX.write(workbook, {
      type: 'buffer',
      bookType: 'xlsx',
      compression: true,
    });

    const check = XLSX.read(content, {
      type: 'buffer',
    });

    if (
      check.SheetNames[0] !== 'Attendance' ||
      XLSX.utils.decode_range(
        check.Sheets.Attendance['!ref']
      ).e.r !== report.length
    ) {
      throw new Error(
        'Workbook integrity check failed; nothing was uploaded.'
      );
    }

    const uploaded = await uploadToSharePoint(
      filename,
      content
    );

    console.log(
      `Uploaded ${filename} (${report.length} rows) to ${uploaded.webUrl}`
    );
  }
} finally {
  await closePool();
}