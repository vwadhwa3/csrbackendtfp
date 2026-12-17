const express = require("express");

const { authenticate } = require("../middleware/auth.middleware");
const { ROLES, requireRole } = require("../middleware/role.middleware");
const {
  listMyTasks,
  getTask,
  completeTask,
  listMyApplications,
  getApplication,
  prepareApplication,
} = require("../controllers/csr.controller");

const router = express.Router();

// Every CSR route: logged in, and role must be CSR (checked on the server).
router.use(authenticate, requireRole(ROLES.CSR));

router.get("/tasks", listMyTasks);
router.get("/tasks/:taskId", getTask);
router.post("/tasks/:taskId/complete", completeTask);

// Read-only: applications on this CSR's cases, and the Information Form to review.
router.get("/applications", listMyApplications);
router.get("/applications/:applicationId", getApplication);

// "Prepare" button: create the application's Google Doc once, then just open it.
router.post("/applications/:applicationId/prepare", prepareApplication);

module.exports = router;
