import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { AuthUser, CurrentUser, SuperAdminOnly } from '../common/decorators';
import { Role } from '../common/roles';
import { InviteUserDto, SetRoleDto, UpdateUserDto } from './users.dto';
import { UsersService } from './users.service';

/** People of the active profile (chosen by the profile guard from the header selection). */
@Controller('users')
@SuperAdminOnly()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@CurrentUser() me: AuthUser) {
    return this.users.list(me.profileId!);
  }

  /** Add a person to this profile. A new person's one-time invite token is in the response, shown to the admin once. */
  @Post()
  invite(@Body() dto: InviteUserDto, @CurrentUser() me: AuthUser) {
    return this.users.invite(dto, me.profileId!);
  }

  /** A fresh invite (not yet accepted) or password-reset link; replaces any earlier link. */
  @Post(':id/link')
  link(@Param('id') id: string) {
    return this.users.issueLink(id);
  }

  /** The person's role in this profile, or super admin for all of them. */
  @Put(':id/role')
  role(@Param('id') id: string, @Body() dto: SetRoleDto, @CurrentUser() me: AuthUser) {
    return this.users.setRole(id, me.profileId!, dto, me.id);
  }

  /** Take away this profile only; the account stays. */
  @Delete(':id/membership')
  remove(@Param('id') id: string, @CurrentUser() me: AuthUser) {
    return this.users.removeFromProfile(id, me.profileId!);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateUserDto, @CurrentUser() me: AuthUser) {
    // Prevent an admin from locking themselves (or the last admin) out.
    if (id === me.id && ((dto.role && dto.role !== Role.Admin) || dto.active === false || dto.superAdmin === false)) {
      throw new BadRequestException('You cannot demote or deactivate your own account');
    }
    return this.users.update(id, dto);
  }
}
