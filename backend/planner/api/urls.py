from django.urls import path

from . import views

urlpatterns = [
    path("health", views.health),
    path("plans", views.PlanView.as_view()),
    path("places", views.PlacesView.as_view()),
    path("scenarios", views.scenario_list),
    path("scenarios/<slug:scenario_id>/plan", views.ScenarioPlanView.as_view()),
]
