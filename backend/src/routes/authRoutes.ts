import { Router } from 'express';
import * as controller from '../controllers/authController';
import { authenticate } from '../middlewares/authMiddleware';
import { validateBody } from '../middlewares/validate';
import { createRateLimiter } from '../middlewares/security';
import { loginSchema, profileSchema, registerSchema } from '../validation/schemas';

const router = Router();
const authLimiter = createRateLimiter(15 * 60 * 1000, 20);

router.post('/register', authLimiter, validateBody(registerSchema), controller.register);
for (const portal of ['CUSTOMER', 'BARBER', 'ADMIN'] as const) {
  const prefix = '/' + portal.toLowerCase();
  router.post(prefix + '/login', authLimiter, validateBody(loginSchema), controller.login(portal));
  router.post(prefix + '/logout', controller.logout(portal));
  router.get(prefix + '/me', authenticate(portal), controller.getMe);
  router.put(prefix + '/profile', authenticate(portal), validateBody(profileSchema), controller.updateMe);
}
// Existing public integrations remain customer-scoped.
router.post('/login', authLimiter, validateBody(loginSchema), controller.login('CUSTOMER'));
router.post('/logout', controller.logout('CUSTOMER'));
router.get('/me', authenticate('CUSTOMER'), controller.getMe);
router.put('/profile', authenticate('CUSTOMER'), validateBody(profileSchema), controller.updateMe);

export default router;
