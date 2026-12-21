import api from './api';

export async function getAllVehicles(params = {}) {
  const response = await api.get('/vehicles', { params });
  return response.data;
}

export async function getVehicleById(id) {
  const response = await api.get(`/vehicles/${id}`);
  return response.data;
}

export async function searchVehicles(filters = {}) {
  const response = await api.post('/vehicles/search', filters);
  return response.data;
}

export async function getVehicleAvailability(id, { from, to }) {
  const response = await api.get(`/vehicles/${id}/availability`, {
    params: { from, to },
  });
  return response.data;
}
